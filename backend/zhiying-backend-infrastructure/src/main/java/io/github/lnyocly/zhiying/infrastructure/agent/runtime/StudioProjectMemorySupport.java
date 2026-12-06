package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentProjectMemoryExtractionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ProjectMemorySettingsRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 项目记忆的宿主侧能力（Y3-PR3 / G6）：{@code memory_search} 的检索工具 + 成功回合后的异步抽取。
 *
 * <p>抽取为什么不阻塞回合（§4.2）：它要再调一次模型，放在回合内会拉长 SSE 与扣费链路；
 * 这里投进单线程有界队列，失败只记日志——最坏结果是「这轮没记住」。
 *
 * <p>抽取调用走 {@link AgentCompactionPort}，与 PR2 摘要同一条宿主端口：因此
 * {@code LlmUsageRecordingAspect} 自动记用量，但<b>不扣用户积分</b>（裁决 #6 的口径）。
 * route 解析复用 gateway 的 {@link StudioCompactPolicy.RouteResolver}（BYOK/渠道/yml 回退），
 * 不在这里猜供应商。
 *
 * <p>写入门槛（全部服务端）：项目开关关闭不抽取；配额默认 500 条；置信度/条数/长度/去重见
 * {@link StudioMemoryCandidates}；{@code (project_id, text_hash)} 唯一索引让重复投递幂等。
 */
@Component
public class StudioProjectMemorySupport implements AgentProjectMemoryExtractionPort {

    private static final Logger LOG = LoggerFactory.getLogger(StudioProjectMemorySupport.class);

    static final String EXTRACTION_SYSTEM_PROMPT = """
            你是知影创作工作台的项目记忆抽取器。从这一轮对话里抽出值得跨会话复用的创作设定。
            只输出一个 JSON 数组（不要 markdown 代码块、不要解释），每项固定为：
            [{"kind": "character|scene|style|decision|preference|fact", "text": string, "confidence": 0..1}]
            - character：角色名与其固定设定（身份、外形、习惯）。
            - scene：地点/场景与其固定视觉设定。
            - style：风格、画幅、色调、镜头语言的既定选择。
            - decision：用户明确拍板的取舍（改名、删改、禁用元素）。
            - preference：用户反复表达的偏好（节奏、篇幅、用词）。
            - fact：其它会影响后续创作的事实（集数、时长、模型参数）。
            只写这一轮里出现过的信息，一条一句话、保留原文里的专有名词；宁少勿多，
            临时性的中间步骤、工具报错、寒暄都不要记。没有可记的返回 []。
            """;

    private final AgentProjectMemoryRepository memories;
    private final ProjectRepository projects;
    private final ProjectMemorySettingsRepository settings;
    private final AgentCompactionPort port;
    private final IModelCatalogDao catalog;
    private final ObjectMapper json;
    private final String extractionModel;
    private final int quota;
    private final ThreadPoolExecutor executor;

    /** gateway 构造后绑定：抽取模型同样走 BYOK/渠道解析，不绕过它。 */
    private StudioCompactPolicy.RouteResolver routes;

    public StudioProjectMemorySupport(AgentProjectMemoryRepository memories,
                                      ProjectRepository projects,
                                      ProjectMemorySettingsRepository settings,
                                      AgentCompactionPort port,
                                      IModelCatalogDao catalog,
                                      ObjectMapper json,
                                      @Value("${zhiying.agent.memory.model:}") String extractionModel,
                                      @Value("${zhiying.agent.memory.quota:500}") int quota) {
        this.memories = memories;
        this.projects = projects;
        this.settings = settings;
        this.port = port;
        this.catalog = catalog;
        this.json = json;
        this.extractionModel = extractionModel == null ? "" : extractionModel.trim();
        this.quota = quota <= 0 ? 500 : quota;
        AtomicInteger seq = new AtomicInteger();
        this.executor = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(128),
                runnable -> {
                    Thread thread = new Thread(runnable, "agent-memory-extract-" + seq.incrementAndGet());
                    thread.setDaemon(true);
                    return thread;
                },
                (runnable, pool) -> LOG.warn("agent memory extraction queue is full; dropping one turn"));
    }

    /** gateway 在构造 factory 之后绑定：抽取 route 与会话 route 同源。 */
    void routes(StudioCompactPolicy.RouteResolver resolver) {
        this.routes = resolver;
    }

    HostMemorySearchTool search() {
        return new HostMemorySearchTool(json, memories, projects, settings);
    }

    // ------------------------------------------------------------------ 投递

    @Override
    public void submit(Request request) {
        if (request == null || isBlank(request.projectId())) {
            return;
        }
        executor.execute(() -> extractQuietly(request));
    }

    /** 异步入口的失败语义：抽不出来只记日志，绝不把异常泄回回合线程。 */
    void extractQuietly(Request request) {
        try {
            extract(request);
        } catch (Exception failure) {
            LOG.warn("agent memory extraction failed: projectId={} runId={} error={}",
                    request.projectId(), request.runId(), failure.toString());
        }
    }

    // ------------------------------------------------------------------ 抽取

    /** @return 实际新写入的条数（重复投递、配额用尽、开关关闭都为 0） */
    int extract(Request request) throws Exception {
        if (request == null || isBlank(request.projectId()) || port == null || routes == null) {
            return 0;
        }
        if (isBlank(request.userText()) && isBlank(request.assistantText())) {
            return 0;
        }
        if (isBlank(request.userId()) || projects.findRole(request.projectId(), request.userId()) == null) {
            return 0;
        }
        if (!settings.isEnabled(request.projectId())) {
            return 0;
        }
        int count = memories.countActive(request.projectId());
        if (count >= quota) {
            LOG.info("agent project memory quota reached: projectId={} count={} quota={}",
                    request.projectId(), count, quota);
            return 0;
        }
        AgentCompactionPort.Result result = port.chat(compactionRequest(request));
        if (result == null || isBlank(result.text())) {
            return 0;
        }
        List<StudioMemoryCandidates.Candidate> candidates = StudioMemoryCandidates.parse(result.text());
        int stored = 0;
        for (StudioMemoryCandidates.Candidate candidate : candidates) {
            if (count >= quota) {
                LOG.info("agent project memory quota reached mid-batch: projectId={} quota={}",
                        request.projectId(), quota);
                break;
            }
            if (memories.insert(entity(request, candidate)) == 0) {
                continue; // 同项目已有同样文本：唯一索引挡住，重复投递因此幂等
            }
            count++;
            stored++;
        }
        return stored;
    }

    private AgentCompactionPort.Request compactionRequest(Request request) throws Exception {
        Target target = target(request);
        StudioAgentFactory.ProviderRoute route =
                routes.resolve(target.providerId(), target.modelId(), target.protocolWire(), request.userId());
        StringBuilder userText = new StringBuilder("本轮用户输入：\n")
                .append(nullToEmpty(request.userText())).append("\n\n本轮助手最终回复：\n")
                .append(nullToEmpty(request.assistantText()));
        if (!isBlank(request.toolSummary())) {
            userText.append("\n\n本轮工具调用摘要：\n").append(request.toolSummary());
        }
        return new AgentCompactionPort.Request(request.userId(), route.providerId(), route.modelId(),
                route.protocol().wireName(), route.baseUrl(), route.apiKey(),
                EXTRACTION_SYSTEM_PROMPT, userText.toString());
    }

    /**
     * 抽取模型默认与会话同模型；配置了 {@code zhiying.agent.memory.model} 且目录里有该行时改用它，
     * 与 PR2 摘要模型的回退规则一致（配置的模型不在目录里就退回会话模型并记一行日志）。
     */
    private Target target(Request request) {
        if (extractionModel.isEmpty() || extractionModel.equals(request.modelId())) {
            return new Target(request.providerId(), request.modelId(), request.protocol());
        }
        Map<String, Object> row = catalog == null ? null : catalog.findByIdAndOperation(extractionModel, "generate");
        if (row == null || row.get("providerId") == null || row.get("protocol") == null) {
            LOG.warn("agent memory model not found in catalog, falling back to the session model: {}",
                    extractionModel);
            return new Target(request.providerId(), request.modelId(), request.protocol());
        }
        return new Target(String.valueOf(row.get("providerId")), extractionModel,
                String.valueOf(row.get("protocol")));
    }

    private AgentProjectMemoryEntity entity(Request request, StudioMemoryCandidates.Candidate candidate) {
        Instant now = Instant.now();
        AgentProjectMemoryEntity memory = new AgentProjectMemoryEntity();
        memory.setId("mem_" + UUID.randomUUID().toString().replace("-", ""));
        memory.setProjectId(request.projectId());
        memory.setWorkspaceId(request.workspaceId());
        memory.setUserId(request.userId());
        memory.setKind(candidate.kind());
        memory.setText(candidate.text());
        memory.setConfidence(candidate.confidence());
        memory.setSourceRunId(request.runId());
        memory.setSourceSessionId(request.sessionId());
        memory.setTextHash(candidate.textHash());
        memory.setCreatedAt(now);
        memory.setUpdatedAt(now);
        return memory;
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }

    private record Target(String providerId, String modelId, String protocolWire) {
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }
}
