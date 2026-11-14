package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.compact.CompactResult;
import io.github.lnyocly.ai4j.agent.memory.MemorySnapshot;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentMemorySnapshotDao;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentMessageDao;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Y3-PR2 压缩策略契约：估算口径、0.75 阈值两侧、条目兜底、切点对齐、
 * 预算护栏、失败不丢条目（裁决 #4）、摘要经宿主端口、审计行写入。
 */
class StudioCompactPolicyTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String SUMMARY_JSON = """
            {"goal":"拍一集雨夜追车","completed":["已确认画幅 9:16"],"pending":["第 3 镜未生成"],\
            "decisions":["主角叫阿岚"],"errors":[],"openQuestions":["夜景要不要霓虹"]}""";

    private static AgentRuntimePort.ChatRequest request() {
        return new AgentRuntimePort.ChatRequest("ai4j_ses_1", "user_1", "ws_1", "ses_1", "run_1",
                "provider_a", "model_a", "anthropic_messages", "hi", Map.of(), List.of());
    }

    private static StudioCompactPolicy.Settings settings(int contextTokens) {
        return new StudioCompactPolicy.Settings(contextTokens, "", 8, 2, 200, 60, 24000);
    }

    private static StudioCompactPolicy.Settings settings(int contextTokens, int maxItems) {
        return new StudioCompactPolicy.Settings(contextTokens, "", 8, 2, maxItems, 60, 24000);
    }

    /** 每轮 {@code perTurn} 条，user 落在 {@code perTurn} 的倍数下标上。 */
    private static List<Object> conversation(int turns, int perTurn, int padding) {
        String filler = "字".repeat(padding);
        List<Object> items = new ArrayList<>();
        for (int turn = 0; turn < turns; turn++) {
            items.add(Map.of("role", "user", "content", "第" + turn + "轮需求" + filler));
            for (int step = 1; step < perTurn; step++) {
                items.add(Map.of("role", step == perTurn - 1 ? "tool" : "assistant",
                        "content", "步骤" + step + "-" + turn + filler));
            }
        }
        return items;
    }

    private static List<Object> conversation(int turns, int padding) {
        return conversation(turns, 3, padding);
    }

    private static IModelCatalogDao catalog(Integer window) {
        IModelCatalogDao catalog = mock(IModelCatalogDao.class);
        when(catalog.findContextWindowTokens(anyString())).thenReturn(window);
        return catalog;
    }

    private static IAgentMessageDao messages(Integer baseline) {
        IAgentMessageDao messages = mock(IAgentMessageDao.class);
        when(messages.lastAssistantTokenInput(anyString())).thenReturn(baseline);
        return messages;
    }

    private static StudioCompactPolicy policy(StudioCompactPolicy.Settings settings, IModelCatalogDao catalog,
                                              IAgentMessageDao messages, IAgentMemorySnapshotDao snapshots,
                                              AgentCompactionPort port) {
        return new StudioCompactPolicy(request(), settings,
                (providerId, modelId, wire, userId) -> new StudioAgentFactory.ProviderRoute(providerId,
                        modelId, ModelProtocol.fromWire(wire), "https://host/", "key"),
                port, catalog, messages, snapshots, JSON);
    }

    private static AgentCompactionPort summarizer(String text) {
        return request -> new AgentCompactionPort.Result(text, request.providerId(), request.modelId(),
                request.protocol(), 1200, 300);
    }

    /** 审计行记录器：一次压缩只允许一行。 */
    private static final class RecordingSnapshots implements IAgentMemorySnapshotDao {
        private final List<Map<String, Object>> rows = new ArrayList<>();
        private String sessionId;
        private String userId;
        private String snapshotJson;
        private String summary;

        @Override
        public int insert(String id, String sessionId, String userId, String snapshotJson,
                          String summary, Instant createdAt) {
            this.sessionId = sessionId;
            this.userId = userId;
            this.snapshotJson = snapshotJson;
            this.summary = summary;
            rows.add(Map.of("id", id, "createdAt", createdAt));
            return 1;
        }
    }

    // ------------------------------------------------------------- estimator

    @Test
    void estimatorUsesTwoPointFiveCharsPerToken() {
        StudioCompactPolicy policy = policy(settings(1000), catalog(1000), messages(null), null, null);

        assertEquals(1000L, policy.estimateTokens(List.<Object>of("a".repeat(2500)), 0));
        // 边界：多一个字符就多一个 token（向上取整，宁可早压不可晚报）。
        assertEquals(1001L, policy.estimateTokens(List.<Object>of("a".repeat(2501)), 0));
        assertEquals(0L, policy.estimateTokens(List.of(), 0));
        // 有基线时只加「本轮新增」增量，不重复计整份历史。
        assertEquals(100L + 3L, policy.estimateTokens(
                List.<Object>of(Map.of("role", "user", "content", "abc")), 100));
    }

    // --------------------------------------------------------------- trigger

    @Test
    void shouldCompactOnBothSidesOfTheThreshold() {
        List<Object> items = List.<Object>of(Map.of("role", "user", "content", "x")); // 5 字符 → 2 token
        int threshold = 750; // 1000 × 0.75

        StudioCompactPolicy below = policy(settings(1000), catalog(1000), messages(threshold - 2), null, null);
        assertEquals(threshold, below.threshold());
        assertFalse(below.shouldCompact(MemorySnapshot.from(items, null)));

        StudioCompactPolicy above = policy(settings(1000), catalog(1000), messages(threshold - 1), null, null);
        assertTrue(above.shouldCompact(MemorySnapshot.from(items, null)));
    }

    @Test
    void missingCatalogWindowFallsBackToConfiguredDefault() {
        StudioCompactPolicy policy = policy(settings(32000), catalog(null), messages(null), null, null);
        assertEquals(24000L, policy.threshold());
    }

    @Test
    void itemCountIsTheFallbackTrigger() {
        StudioCompactPolicy policy = policy(settings(1_000_000), catalog(1_000_000), messages(null), null, null);
        assertFalse(policy.shouldCompact(MemorySnapshot.from(conversation(66, 0), null))); // 198 条
        assertTrue(policy.shouldCompact(MemorySnapshot.from(conversation(67, 0), null)));   // 201 条
    }

    // ---------------------------------------------------- failure semantics

    /** 防回归核心用例（裁决 #4）：摘要调用炸掉，条目一个都不能少。 */
    @Test
    void summarizerFailureKeepsEveryItem() {
        List<Object> items = conversation(40, 0);
        AgentCompactionPort broken = request -> {
            throw new IllegalStateException("upstream 500");
        };

        CompactResult result = policy(settings(1000), catalog(1000), messages(null),
                new RecordingSnapshots(), broken).compact(MemorySnapshot.from(items, null));

        assertNotNull(result);
        assertEquals(120, result.getMemory().getItems().size());
        assertEquals(items, result.getMemory().getItems());
        assertTrue(result.getSummary().isEmpty());
        assertEquals("provider_error", result.getContextReport().getNotes().get(0));
    }

    /** 同回合失败一次后不再触发：否则每个 ReAct 步都会重试摘要、重复下发失败提示。 */
    @Test
    void failureStopsFurtherCompactionWithinTheTurn() {
        int[] calls = {0};
        AgentCompactionPort broken = request -> {
            calls[0]++;
            throw new IllegalStateException("upstream 500");
        };
        StudioCompactPolicy policy = policy(settings(1000), catalog(1000), messages(900),
                new RecordingSnapshots(), broken);
        MemorySnapshot big = MemorySnapshot.from(conversation(40, 0), null);

        assertTrue(policy.shouldCompact(big));
        policy.compact(big);

        assertFalse(policy.shouldCompact(big));
        assertEquals(1, calls[0]);
    }

    @Test
    void emptySummaryKeepsEveryItem() {
        CompactResult result = policy(settings(1000), catalog(1000), messages(null),
                new RecordingSnapshots(), summarizer("   "))
                .compact(MemorySnapshot.from(conversation(40, 0), null));

        assertEquals(120, result.getMemory().getItems().size());
        assertTrue(result.getSummary().isEmpty());
        assertEquals("empty_summary", result.getContextReport().getNotes().get(0));
    }

    // -------------------------------------------------------- cut alignment

    @Test
    void cutAlignsToAUserMessage() {
        // 12 条、保留窗口 8 条 → 朴素切点 4 落在 assistant 上，必须回退到 3（user）开局。
        List<Object> items = conversation(4, 0);
        CompactResult result = policy(settings(1000), catalog(1000), messages(null),
                new RecordingSnapshots(), summarizer(SUMMARY_JSON)).compact(MemorySnapshot.from(items, null));

        List<Object> kept = result.getMemory().getItems();
        assertEquals(9, kept.size());
        assertEquals("user", ((Map<?, ?>) kept.get(0)).get("role"));
        assertEquals(3, result.getContextReport().getDroppedItemCount());
    }

    @Test
    void keepWindowCoversTheLastTwoUserTurns() {
        // 每轮 6 条、共 3 轮：最近 8 条会切断最后一轮之外的前因，2 个 user 轮要求保留 12 条。
        List<Object> items = conversation(3, 6, 0);
        CompactResult result = policy(settings(1000), catalog(1000), messages(null),
                new RecordingSnapshots(), summarizer(SUMMARY_JSON)).compact(MemorySnapshot.from(items, null));

        List<Object> kept = result.getMemory().getItems();
        assertEquals(12, kept.size());
        assertEquals("user", ((Map<?, ?>) kept.get(0)).get("role"));
        assertEquals(6, result.getContextReport().getDroppedItemCount());
    }

    // ----------------------------------------------------------------- budget

    @Test
    void budgetGuardSkipsInsteadOfDroppingUnsummarizedItems() {
        // 每条 20000 字：任何批次都超过 24k 字符上限，缩不下去 → 本轮不压缩、不调摘要。
        List<Object> items = conversation(40, 20000);
        AtomicInteger calls = new AtomicInteger();
        AgentCompactionPort port = request -> {
            calls.incrementAndGet();
            return new AgentCompactionPort.Result(SUMMARY_JSON, "provider_a", "model_a",
                    "anthropic_messages", 1, 1);
        };

        CompactResult result = policy(settings(1000), catalog(1000), messages(null),
                new RecordingSnapshots(), port).compact(MemorySnapshot.from(items, null));

        assertEquals(120, result.getMemory().getItems().size());
        assertEquals("budget_exceeded", result.getContextReport().getNotes().get(0));
        assertEquals(0, calls.get());
    }

    @Test
    void singleBatchIsCappedAtMaxSummarizeItems() {
        CompactResult result = policy(settings(1000), catalog(1000), messages(null),
                new RecordingSnapshots(), summarizer(SUMMARY_JSON))
                .compact(MemorySnapshot.from(conversation(40, 0), null)); // 120 条

        // 单次最多摘要 60 条（切点对齐 user），保留 60 条；剩下的下一轮继续压。
        assertEquals(60, result.getContextReport().getDroppedItemCount());
        assertEquals(60, result.getMemory().getItems().size());
        assertTrue(result.getMemory().getSummary().contains("## 目标"));
    }

    // -------------------------------------------------------------- host port

    @Test
    void summarizationGoesThroughTheHostPortWithTheResolvedRoute() throws Exception {
        AgentCompactionPort port = mock(AgentCompactionPort.class);
        when(port.chat(any())).thenAnswer(call -> {
            AgentCompactionPort.Request sent = call.getArgument(0);
            return new AgentCompactionPort.Result(SUMMARY_JSON, sent.providerId(), sent.modelId(),
                    sent.protocol(), 1200, 300);
        });
        policy(settings(1000), catalog(1000), messages(null), new RecordingSnapshots(), port)
                .compact(MemorySnapshot.from(conversation(40, 0), null));

        ArgumentCaptor<AgentCompactionPort.Request> captor =
                ArgumentCaptor.forClass(AgentCompactionPort.Request.class);
        verify(port).chat(captor.capture());
        AgentCompactionPort.Request sent = captor.getValue();
        assertEquals("user_1", sent.userId());
        assertEquals("provider_a", sent.providerId());
        assertEquals("model_a", sent.modelId());
        assertEquals("anthropic_messages", sent.protocol());
        assertEquals("https://host/", sent.baseUrl());
        assertEquals("key", sent.apiKey());
        assertTrue(sent.systemPrompt().contains("\"goal\""));
        assertTrue(sent.systemPrompt().contains("已确认的生成参数"));
        assertTrue(sent.userText().contains("第0轮需求"));
        assertFalse(sent.userText().contains("第39轮需求"), "保留窗口内的新对话不进摘要输入");
    }

    @Test
    void configuredCompactModelIsRoutedThroughTheCatalog() throws Exception {
        IModelCatalogDao catalog = catalog(1000);
        when(catalog.findByIdAndOperation("cheap-model", "generate")).thenReturn(
                Map.of("providerId", "provider_b", "protocol", "openai_chat_completions"));
        AgentCompactionPort port = mock(AgentCompactionPort.class);
        when(port.chat(any())).thenAnswer(call -> {
            AgentCompactionPort.Request sent = call.getArgument(0);
            return new AgentCompactionPort.Result(SUMMARY_JSON, sent.providerId(), sent.modelId(),
                    sent.protocol(), 1, 1);
        });
        StudioCompactPolicy policy = new StudioCompactPolicy(request(),
                new StudioCompactPolicy.Settings(1000, "cheap-model", 8, 2, 200, 60, 24000),
                (providerId, modelId, wire, userId) -> new StudioAgentFactory.ProviderRoute(providerId,
                        modelId, ModelProtocol.fromWire(wire), "https://cheap/", "cheap-key"),
                port, catalog, messages(null), new RecordingSnapshots(), JSON);

        policy.compact(MemorySnapshot.from(conversation(40, 0), null));

        ArgumentCaptor<AgentCompactionPort.Request> captor =
                ArgumentCaptor.forClass(AgentCompactionPort.Request.class);
        verify(port).chat(captor.capture());
        assertEquals("provider_b", captor.getValue().providerId());
        assertEquals("cheap-model", captor.getValue().modelId());
        assertEquals("openai_chat_completions", captor.getValue().protocol());
        assertEquals("https://cheap/", captor.getValue().baseUrl());
    }

    // ---------------------------------------------------------------- audit

    @Test
    void successWritesOneAuditRow() throws Exception {
        RecordingSnapshots snapshots = new RecordingSnapshots();
        policy(settings(1000), catalog(1000), messages(900), snapshots, summarizer(SUMMARY_JSON))
                .compact(MemorySnapshot.from(conversation(40, 0), null));

        assertEquals(1, snapshots.rows.size());
        assertEquals("ses_1", snapshots.sessionId);
        assertEquals("user_1", snapshots.userId);
        JsonNode row = JSON.readTree(snapshots.snapshotJson);
        assertEquals("token_threshold", row.path("reason").asText());
        assertEquals(60, row.path("keptItems").asInt());
        assertEquals(60, row.path("summarizedItems").asInt());
        assertEquals("model_a", row.path("modelId").asText());
        assertEquals(1200, row.path("tokensIn").asInt());
        assertEquals(300, row.path("tokensOut").asInt());
        assertEquals(750L, row.path("threshold").asLong());
        assertTrue(row.path("estimateTokens").asLong() > row.path("threshold").asLong());
        assertTrue(row.path("summary").asText().contains("## 目标"));
        assertEquals(row.path("summary").asText(), snapshots.summary);
        assertTrue(snapshots.rows.get(0).get("id").toString().startsWith("memsnap_"));
    }

    @Test
    void failureWritesNoAuditRow() {
        RecordingSnapshots snapshots = new RecordingSnapshots();
        policy(settings(1000), catalog(1000), messages(null), snapshots, summarizer(""))
                .compact(MemorySnapshot.from(conversation(40, 0), null));
        assertTrue(snapshots.rows.isEmpty());
    }

    /** 组件级集成：120 条 items 触发一次压缩 → 摘要非空、条目数下降、审计行写入。 */
    @Test
    void integration120ItemsCompactsOnce() {
        RecordingSnapshots snapshots = new RecordingSnapshots();
        List<Object> items = conversation(40, 0);
        StudioCompactPolicy policy = policy(settings(1000), catalog(1000), messages(900), snapshots,
                summarizer(SUMMARY_JSON));
        MemorySnapshot before = MemorySnapshot.from(items, null);

        assertTrue(policy.shouldCompact(before));
        CompactResult result = policy.compact(before);

        assertFalse(result.getSummary().isBlank());
        assertTrue(result.getMemory().getItems().size() < items.size());
        assertEquals(1, snapshots.rows.size());
    }
}
