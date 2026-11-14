package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.compact.CompactPolicy;
import io.github.lnyocly.ai4j.agent.compact.CompactResult;
import io.github.lnyocly.ai4j.agent.context.ContextReport;
import io.github.lnyocly.ai4j.agent.memory.MemorySnapshot;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentMemorySnapshotDao;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentMessageDao;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Y3-PR2 / G6 上下文压缩策略：token 估算触发 + 摘要模型压缩 + <b>失败不丢条目</b>。
 *
 * <p>为什么不用 ai4j 的 {@code LlmCompactPolicy}：它在摘要调用失败时用一句
 * 「summary unavailable」占位摘要替换整份 memory（{@code LlmCompactPolicy.java:149-157}），
 * 对长会话的创作工具是静默数据丢失（裁决 #4）。这里的失败语义相反：
 * 摘要调用失败/超时/输出为空 → 返回内存原样快照 + 空 summary，本轮不压缩，
 * memory 条目一个不丢；事件桥把空 summary 判为 {@code memory.compaction_failed}。
 *
 * <p>触发（§3.1）：{@code estimate > contextWindow × 0.75}，或条目数超过兜底上限（默认 200）。
 * 估算 = 上一回合 provider 实测 {@code token_input} 基线 + 本轮新增内容字符数 / 2.5；
 * 基线缺失（新会话）时整份按字符估算。条数与上下文长度不相关，只做估算失真的兜底。
 *
 * <p>调用点由 ai4j 保证：{@code BaseAgentRuntime} 每步建 prompt 前调用
 * {@code shouldCompact} + {@code compact}（{@code BaseAgentRuntime.java:204-206}, {@code :358-384}）。
 * reasoning 历史不裁剪（裁决 #16）：它落在 {@code agent_message.parts_json}，
 * 不是 memory item，本策略只读 memory items，因此不会触碰它。
 */
final class StudioCompactPolicy implements CompactPolicy {

    private static final Logger LOG = LoggerFactory.getLogger(StudioCompactPolicy.class);

    /** 中文与代码块混排时 4 字符/token 会系统性低估，取保守值（§3.1）。 */
    static final double CHARS_PER_TOKEN = 2.5d;
    static final double THRESHOLD_RATIO = 0.75d;

    static final String REASON_TOKEN_THRESHOLD = "token_threshold";
    static final String REASON_ITEM_LIMIT = "item_limit";
    static final String REASON_PROVIDER_ERROR = "provider_error";
    static final String REASON_EMPTY_SUMMARY = "empty_summary";
    static final String REASON_BUDGET_EXCEEDED = "budget_exceeded";

    /** 创作场景摘要提示词：关注角色、风格、已确认的生成参数、未完成的镜头（不照搬 coding summarizer）。 */
    static final String SUMMARY_SYSTEM_PROMPT = """
            你是知影创作工作台的会话摘要器。把旧对话压缩成后续回合还能直接用的创作上下文。
            只输出一个 JSON 对象（不要 markdown 代码块、不要解释），键固定为：
            {"goal": string, "completed": [string], "pending": [string], "decisions": [string], \
            "errors": [string], "openQuestions": [string]}
            - goal：用户这一阶段要做的创作目标（题材、集数或镜头范围）。
            - completed：已经确认并落地的内容：角色设定、风格、已确认的生成参数（画幅、时长、模型）、\
            已写入画布或世界书的条目。
            - pending：还没做完的分镜、镜头与生成任务。
            - decisions：用户明确拍板的取舍（风格、角色名、禁用元素）。
            - errors：失败过、后续要避免的生成参数或工具报错。
            - openQuestions：还没确认、后续要追问用户的问题。
            每条一行、尽量短；保留角色名、镜头编号、模型 id 与参数值原文。没有内容的键用空数组。\
            """;

    private static final Map<String, String> SECTION_TITLES = Map.of(
            "completed", "已完成",
            "pending", "待办",
            "decisions", "已确认的决定",
            "errors", "错误与坑",
            "openQuestions", "待澄清");

    private static final List<String> KEYS = List.of("completed", "pending", "decisions", "errors", "openQuestions");

    /** 压缩参数（缺省值即 §3.1/§3.2 的推荐值；可由 zhiying.agent.compact.* 覆盖）。 */
    record Settings(int defaultContextTokens, String compactModel, int keepRecentItems, int keepRecentTurns,
                    int maxItems, int maxSummarizeItems, int maxSummarizeChars) {

        static Settings defaults() {
            return new Settings(32000, "", 8, 2, 200, 60, 24000);
        }

        Settings withCompactModel(String model) {
            return new Settings(defaultContextTokens, model == null ? "" : model, keepRecentItems,
                    keepRecentTurns, maxItems, maxSummarizeItems, maxSummarizeChars);
        }

        Settings withContextWindow(int tokens) {
            return new Settings(tokens, compactModel, keepRecentItems, keepRecentTurns, maxItems,
                    maxSummarizeItems, maxSummarizeChars);
        }
    }

    /** 复用 gateway 的 route 解析（BYOK / 渠道 / yml 回退），摘要模型绝不绕过它。 */
    @FunctionalInterface
    interface RouteResolver {
        StudioAgentFactory.ProviderRoute resolve(String providerId, String modelId, String protocolWire,
                                                 String userId);
    }

    private final AgentRuntimePort.ChatRequest request;
    private final Settings settings;
    private final RouteResolver routes;
    private final AgentCompactionPort port;
    private final IModelCatalogDao catalog;
    private final IAgentMessageDao messages;
    private final IAgentMemorySnapshotDao snapshots;
    private final ObjectMapper json;

    private Long baselineTokens;
    private Long threshold;
    /** 本回合摘要已失败一次：之后每步都不再触发，避免重复失败提示与重复摘要调用（策略一回合一实例）。 */
    private boolean failedThisTurn;

    StudioCompactPolicy(AgentRuntimePort.ChatRequest request, Settings settings, RouteResolver routes,
                        AgentCompactionPort port, IModelCatalogDao catalog, IAgentMessageDao messages,
                        IAgentMemorySnapshotDao snapshots, ObjectMapper json) {
        this.request = request;
        this.settings = settings == null ? Settings.defaults() : settings;
        this.routes = routes;
        this.port = port;
        this.catalog = catalog;
        this.messages = messages;
        this.snapshots = snapshots;
        this.json = json == null ? new ObjectMapper() : json;
    }

    // ---------------------------------------------------------------- trigger

    @Override
    public boolean shouldCompact(MemorySnapshot snapshot) {
        List<Object> items = snapshot == null ? null : snapshot.getItems();
        if (failedThisTurn || items == null || items.isEmpty()) {
            return false;
        }
        if (items.size() > settings.maxItems()) {
            return true;
        }
        return estimateTokens(items, baselineTokens()) > threshold();
    }

    /** §3.1 估算：有基线只加「本轮新增」增量，没有基线整份按字符估算。 */
    long estimateTokens(List<Object> items, long baseline) {
        if (baseline <= 0) {
            return (long) Math.ceil(charsOf(items) / CHARS_PER_TOKEN);
        }
        return baseline + (long) Math.ceil(charsOfCurrentTurn(items) / CHARS_PER_TOKEN);
    }

    long threshold() {
        if (threshold == null) {
            Integer window = catalog == null ? null : catalog.findContextWindowTokens(request.modelId());
            int budget = window == null || window <= 0 ? settings.defaultContextTokens() : window;
            threshold = (long) Math.floor(budget * THRESHOLD_RATIO);
        }
        return threshold;
    }

    /** 上一回合 provider 实测的输入量；同一次 run 内只查一次。 */
    long baselineTokens() {
        if (baselineTokens == null) {
            Integer value = messages == null ? null : messages.lastAssistantTokenInput(request.sessionId());
            baselineTokens = value == null || value < 0 ? 0L : value.longValue();
        }
        return baselineTokens;
    }

    // ---------------------------------------------------------------- compact

    @Override
    public CompactResult compact(MemorySnapshot snapshot) {
        List<Object> items = snapshot == null ? null : snapshot.getItems();
        if (items == null || items.isEmpty()) {
            return null;
        }
        int keepWindow = Math.max(settings.keepRecentItems(),
                itemsInRecentTurns(items, settings.keepRecentTurns()));
        int cut = turnBoundaryCut(items, items.size() - keepWindow);
        if (cut <= 0 || cut >= items.size()) {
            return null;
        }
        int end = summarizeEnd(items, cut);
        if (end <= 0) {
            return failed(snapshot, REASON_BUDGET_EXCEEDED);
        }

        List<Object> summarized = new ArrayList<>(items.subList(0, end));
        AgentCompactionPort.Result result;
        try {
            result = port == null ? null : port.chat(summaryRequest(summarized, snapshot.getSummary()));
        } catch (Exception failure) {
            LOG.warn("agent compaction summarization failed: sessionId={} error={}",
                    request.sessionId(), failure.toString());
            return failed(snapshot, REASON_PROVIDER_ERROR);
        }
        if (result == null || result.text() == null || result.text().isBlank()) {
            return failed(snapshot, REASON_EMPTY_SUMMARY);
        }

        String reason = reason(items);
        JsonNode structured = readJsonObject(result.text());
        String summary = renderSummary(result.text(), structured);
        List<Object> kept = new ArrayList<>(items.subList(end, items.size()));
        writeAudit(reason, items, summarized.size(), kept.size(), result, summary);
        return CompactResult.builder()
                .memory(MemorySnapshot.from(kept, summary))
                .summary(summary)
                .completed(entries(structured, "completed"))
                .pending(entries(structured, "pending"))
                .decisions(entries(structured, "decisions"))
                .failedCommands(entries(structured, "errors"))
                .openQuestions(entries(structured, "openQuestions"))
                .contextReport(ContextReport.builder()
                        .sourceItemCount(items.size())
                        .projectedItemCount(kept.size())
                        .droppedItemCount(summarized.size())
                        .notes(List.of(reason))
                        .build())
                .build();
    }

    /** 失败：memory 原样返回、summary 为空；runtime 的 restore 因此是无操作。 */
    private CompactResult failed(MemorySnapshot snapshot, String reason) {
        failedThisTurn = true;
        List<Object> items = snapshot.getItems() == null ? List.of() : snapshot.getItems();
        return CompactResult.builder()
                .memory(MemorySnapshot.from(items, snapshot.getSummary()))
                .summary("")
                .contextReport(ContextReport.builder()
                        .sourceItemCount(items.size())
                        .projectedItemCount(items.size())
                        .droppedItemCount(0)
                        .notes(List.of(reason))
                        .build())
                .build();
    }

    private String reason(List<Object> items) {
        return items.size() > settings.maxItems() ? REASON_ITEM_LIMIT : REASON_TOKEN_THRESHOLD;
    }

    /**
     * 预算护栏（§3.2）：单次最多摘要 {@code maxSummarizeItems} 条，输入上限 {@code maxSummarizeChars} 字符。
     * 超限就缩小批次（对齐 user 轮边界），缩到 0 说明这一轮不能安全地压——跳过并记录，
     * 绝不在摘要输入被截断的情况下删条目（那才是真丢数据）。
     */
    private int summarizeEnd(List<Object> items, int cut) {
        int end = cut;
        if (end > settings.maxSummarizeItems()) {
            end = turnBoundaryCut(items, settings.maxSummarizeItems());
        }
        while (end > 0 && charsOf(items.subList(0, end)) > settings.maxSummarizeChars()) {
            int next = turnBoundaryCut(items, end - 1);
            if (next <= 0) {
                return 0;
            }
            end = next;
        }
        return end;
    }

    // -------------------------------------------------------------- summarizer

    private record SummaryTarget(String providerId, String modelId, String protocolWire) {
    }

    private AgentCompactionPort.Request summaryRequest(List<Object> summarized, String previousSummary)
            throws Exception {
        StringBuilder userText = new StringBuilder();
        if (previousSummary != null && !previousSummary.isBlank()) {
            userText.append("已有摘要（其中仍然有效的设定与决定要保留）：\n")
                    .append(previousSummary.trim()).append("\n\n");
        }
        userText.append("需要压缩的旧对话（JSON 数组，按时间顺序）：\n")
                .append(json.writeValueAsString(summarized));

        SummaryTarget target = summaryTarget();
        StudioAgentFactory.ProviderRoute route =
                routes.resolve(target.providerId(), target.modelId(), target.protocolWire(), request.userId());
        return new AgentCompactionPort.Request(request.userId(), route.providerId(), route.modelId(),
                route.protocol().wireName(), route.baseUrl(), route.apiKey(),
                SUMMARY_SYSTEM_PROMPT, userText.toString());
    }

    /** 默认会话同模型；配置了 compact.model 且目录里有该行时改用它（裁决 #7），否则退回同模型。 */
    private SummaryTarget summaryTarget() {
        String configured = settings.compactModel() == null ? "" : settings.compactModel().trim();
        if (configured.isEmpty() || configured.equals(request.modelId())) {
            return new SummaryTarget(request.providerId(), request.modelId(), request.protocol());
        }
        Map<String, Object> row = catalog == null ? null : catalog.findByIdAndOperation(configured, "generate");
        if (row == null || row.get("providerId") == null || row.get("protocol") == null) {
            LOG.warn("agent compact model not found in catalog, falling back to the session model: {}",
                    configured);
            return new SummaryTarget(request.providerId(), request.modelId(), request.protocol());
        }
        return new SummaryTarget(String.valueOf(row.get("providerId")), configured,
                String.valueOf(row.get("protocol")));
    }

    /** 结构化摘要 → 人读的分节文本；模型返回散文时原样保留（不因解析失败丢摘要）。 */
    private String renderSummary(String raw, JsonNode root) {
        if (root == null) {
            return raw.trim();
        }
        StringBuilder text = new StringBuilder();
        String goal = root.path("goal").asText("").trim();
        if (!goal.isEmpty()) {
            text.append("## 目标\n").append(goal).append('\n');
        }
        for (String key : KEYS) {
            List<String> values = entries(root, key);
            if (values.isEmpty()) {
                continue;
            }
            text.append("\n## ").append(SECTION_TITLES.get(key)).append('\n');
            for (String value : values) {
                text.append("- ").append(value).append('\n');
            }
        }
        return text.isEmpty() ? raw.trim() : text.toString().trim();
    }

    private List<String> entries(JsonNode root, String key) {
        List<String> values = new ArrayList<>();
        if (root == null || root.path(key).isMissingNode()) {
            return values;
        }
        JsonNode node = root.path(key);
        if (node.isArray()) {
            for (JsonNode entry : node) {
                String value = entry.asText("").trim();
                if (!value.isEmpty()) {
                    values.add(value);
                }
            }
        } else {
            String value = node.asText("").trim();
            if (!value.isEmpty()) {
                values.add(value);
            }
        }
        return values;
    }

    /** 容错括起代码块或前后夹一句解释的 JSON；找不到对象返回 null。 */
    private JsonNode readJsonObject(String raw) {
        if (raw == null) {
            return null;
        }
        int start = raw.indexOf('{');
        int end = raw.lastIndexOf('}');
        if (start < 0 || end <= start) {
            return null;
        }
        try {
            JsonNode node = json.readTree(raw.substring(start, end + 1));
            return node != null && node.isObject() ? node : null;
        } catch (Exception notJson) {
            return null;
        }
    }

    // ------------------------------------------------------------------ audit

    /** §3.3：压缩成功写一行审计；写失败只告警，不能让已完成的压缩变成回合失败。 */
    private void writeAudit(String reason, List<Object> items, int summarizedItems, int keptItems,
                            AgentCompactionPort.Result result, String summary) {
        if (snapshots == null) {
            return;
        }
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("reason", reason);
        row.put("estimateTokens", estimateTokens(items, baselineTokens()));
        row.put("threshold", threshold());
        row.put("keptItems", keptItems);
        row.put("summarizedItems", summarizedItems);
        row.put("modelId", result.modelId());
        row.put("summary", summary);
        row.put("tokensIn", result.inputTokens());
        row.put("tokensOut", result.outputTokens());
        try {
            snapshots.insert("memsnap_" + UUID.randomUUID().toString().replace("-", ""),
                    request.sessionId(), request.userId(), json.writeValueAsString(row), summary, Instant.now());
        } catch (Exception failure) {
            LOG.warn("agent compaction audit write failed: sessionId={} error={}",
                    request.sessionId(), failure.toString());
        }
    }

    // ------------------------------------------------------------------ utils

    /** 本轮新增内容：最后一条 user 消息起到末尾（含工具结果与中间 assistant 步）。 */
    static int charsOfCurrentTurn(List<Object> items) {
        for (int i = items.size() - 1; i >= 0; i--) {
            if (isUserTurn(items.get(i))) {
                return charsOf(items.subList(i, items.size()));
            }
        }
        return charsOf(items);
    }

    /** memory item 的文本体量：取所有字符串叶子的长度（role 标签也计入，估算只需保守）。 */
    static int charsOf(List<?> items) {
        int total = 0;
        for (Object item : items) {
            total += charsOf(item);
        }
        return total;
    }

    private static int charsOf(Object node) {
        if (node == null) {
            return 0;
        }
        if (node instanceof CharSequence text) {
            return text.length();
        }
        if (node instanceof Map<?, ?> map) {
            int total = 0;
            for (Object value : map.values()) {
                total += charsOf(value);
            }
            return total;
        }
        if (node instanceof Iterable<?> iterable) {
            int total = 0;
            for (Object value : iterable) {
                total += charsOf(value);
            }
            return total;
        }
        return String.valueOf(node).length();
    }

    /** 最近 N 个 user 轮覆盖的条目数；不足 N 轮返回 0（只用条数窗口）。 */
    static int itemsInRecentTurns(List<Object> items, int turns) {
        if (turns <= 0) {
            return 0;
        }
        int seen = 0;
        for (int i = items.size() - 1; i >= 0; i--) {
            if (isUserTurn(items.get(i))) {
                seen++;
                if (seen >= turns) {
                    return items.size() - i;
                }
            }
        }
        return 0;
    }

    /**
     * 切点对齐 user 消息：从朴素切点往回找最近的 user 消息，避免把 assistant / tool 结果
     * 和它的前因切开（与 {@code LlmCompactPolicy#findTurnBoundaryCut} 同一语义，本地实现）。
     */
    static int turnBoundaryCut(List<Object> items, int naiveCut) {
        if (naiveCut <= 0 || naiveCut >= items.size()) {
            return naiveCut;
        }
        for (int i = naiveCut; i > 0; i--) {
            if (isUserTurn(items.get(i))) {
                return i;
            }
        }
        return isUserTurn(items.get(0)) ? 0 : naiveCut;
    }

    private static boolean isUserTurn(Object item) {
        return item instanceof Map<?, ?> map && "user".equals(map.get("role"));
    }
}
