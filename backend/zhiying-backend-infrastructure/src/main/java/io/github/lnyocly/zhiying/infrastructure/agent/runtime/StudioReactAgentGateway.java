package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.AgentBuilder;
import io.github.lnyocly.ai4j.agent.AgentResult;
import io.github.lnyocly.ai4j.agent.AgentSession;
import io.github.lnyocly.ai4j.agent.Agents;
import io.github.lnyocly.ai4j.agent.event.AgentEvent;
import io.github.lnyocly.ai4j.agent.event.AgentListener;
import io.github.lnyocly.ai4j.agent.memory.InMemoryAgentMemory;
import io.github.lnyocly.ai4j.agent.session.AgentSessionMetadata;
import io.github.lnyocly.ai4j.agent.session.AgentSessionSnapshot;
import io.github.lnyocly.ai4j.agent.session.AgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.JdbcAgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.JdbcAgentSessionStoreConfig;
import io.github.lnyocly.ai4j.agent.skill.AgentSkillResolver;
import io.github.lnyocly.ai4j.agent.AgentRequest;
import io.github.lnyocly.ai4j.agent.tool.StaticToolRegistry;
import io.github.lnyocly.ai4j.agent.trace.CompositeTraceExporter;
import io.github.lnyocly.ai4j.agent.trace.ConsoleTraceExporter;
import io.github.lnyocly.ai4j.agent.trace.TraceConfig;
import io.github.lnyocly.ai4j.agent.trace.TraceExporter;
import io.github.lnyocly.ai4j.agent.trace.TracePricing;
import io.github.lnyocly.ai4j.agent.trace.TracePricingResolver;
import io.github.lnyocly.ai4j.config.AnthropicConfig;
import io.github.lnyocly.ai4j.harness.AgentHarness;
import io.github.lnyocly.ai4j.harness.HarnessActor;
import io.github.lnyocly.ai4j.harness.HarnessAdapterDelivery;
import io.github.lnyocly.ai4j.harness.HarnessAdapterState;
import io.github.lnyocly.ai4j.harness.HarnessExecutionAdapter;
import io.github.lnyocly.ai4j.harness.HarnessExecutionAdapterSession;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.ai4j.harness.HarnessPersistence;
import io.github.lnyocly.ai4j.harness.HarnessRunBudget;
import io.github.lnyocly.ai4j.harness.HarnessRunRequest;
import io.github.lnyocly.ai4j.harness.HarnessRunResult;
import io.github.lnyocly.ai4j.harness.HarnessTaskSpec;
import io.github.lnyocly.ai4j.harness.TaskStatus;
import io.github.lnyocly.ai4j.harness.WaitRecord;
import io.github.lnyocly.ai4j.harness.WaitType;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentTraceSpanDao;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.StudioLlmProperties;
import io.github.lnyocly.zhiying.infrastructure.agent.replay.PerRunJsonlCaptureSink;
import io.github.lnyocly.zhiying.infrastructure.agent.skill.Ai4jSkillCatalogAdapter;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.infrastructure.agent.trace.JdbcAgentTraceExporter;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.nio.file.Path;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import java.util.regex.Pattern;

/**
 * Multi-user ReAct gateway with host-mediated ask_user function call.
 */
@Component
public class StudioReactAgentGateway implements AgentRuntimePort, HarnessExecutionAdapter {

    private static final Pattern SECRET_PATTERN =
            Pattern.compile("(sk-[A-Za-z0-9_-]{8,}|Bearer\\s+\\S+)");

    private final DataSource dataSource;
    private final StudioLlmProperties llmProperties;
    private final ProviderResolver providerResolver;
    private final ObjectMapper objectMapper;
    private final SkillCatalogPort skillCatalog;
    private final AgentSkillResolver skillResolver;
    private final IAgentTraceSpanDao traceSpanDao;
    private final IModelCatalogDao modelCatalogDao;

    @Value("${zhiying.agent.trace.record-input:true}")
    private boolean traceRecordInput;
    @Value("${zhiying.agent.trace.record-output:true}")
    private boolean traceRecordOutput;
    @Value("${zhiying.agent.trace.record-tool-args:true}")
    private boolean traceRecordToolArgs;
    @Value("${zhiying.agent.trace.record-tool-output:true}")
    private boolean traceRecordToolOutput;
    @Value("${zhiying.agent.trace.console:false}")
    private boolean traceConsole;
    @Value("${zhiying.agent.capture.dir:./data/agent-capture}")
    private String captureDir;

    private AgentSessionStore sessionStore;
    private PerRunJsonlCaptureSink captureSink;
    private TraceConfig traceConfig;
    private TraceExporter traceExporter;
    private AgentHarness harness;
    private final ConcurrentHashMap<String, Agent> agentsByRoute = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, TracePricing> pricingByModel = new ConcurrentHashMap<>();
    /** Per-turn live context keyed by zhiying session id; registered only inside chat(). */
    private final ConcurrentHashMap<String, StudioHarnessSliceSupport.LiveSlice> liveSlices =
            new ConcurrentHashMap<>();

    public StudioReactAgentGateway(DataSource dataSource, StudioLlmProperties llmProperties,
                                   ProviderResolver providerResolver, ObjectMapper objectMapper) {
        this(dataSource, llmProperties, providerResolver, objectMapper, null, null, null);
    }

    @Autowired
    public StudioReactAgentGateway(DataSource dataSource, StudioLlmProperties llmProperties,
                                   ProviderResolver providerResolver, ObjectMapper objectMapper,
                                   Ai4jSkillCatalogAdapter skillCatalog,
                                   IAgentTraceSpanDao traceSpanDao, IModelCatalogDao modelCatalogDao) {
        this.dataSource = dataSource;
        this.llmProperties = llmProperties;
        this.providerResolver = providerResolver;
        this.objectMapper = objectMapper;
        this.skillCatalog = skillCatalog;
        this.skillResolver = skillCatalog == null ? null : skillCatalog.agentSkillResolver();
        this.traceSpanDao = traceSpanDao;
        this.modelCatalogDao = modelCatalogDao;
    }

    @PostConstruct
    void init() {
        this.sessionStore = new JdbcAgentSessionStore(
                JdbcAgentSessionStoreConfig.builder()
                        .dataSource(dataSource)
                        .tableName("ai4j_agent_session")
                        .initializeSchema(false)
                        .build()
        );
        Configuration configuration = new Configuration();
        AnthropicConfig anthropicConfig = new AnthropicConfig();
        anthropicConfig.setApiHost("https://api.anthropic.com/");
        anthropicConfig.setApiKey("");
        configuration.setAnthropicConfig(anthropicConfig);
        // messages service constructed inside Agents.react().anthropicMessages(...)
        this.traceConfig = TraceConfig.builder()
                .recordModelInput(traceRecordInput)
                .recordModelOutput(traceRecordOutput)
                .recordToolArgs(traceRecordToolArgs)
                .recordToolOutput(traceRecordToolOutput)
                .masker((value) -> value == null ? null : SECRET_PATTERN.matcher(value).replaceAll("***"))
                .pricingResolver(this::resolvePricing)
                .build();
        TraceExporter jdbc = traceSpanDao == null ? null : new JdbcAgentTraceExporter(traceSpanDao);
        if (traceConsole) {
            ConsoleTraceExporter console = new ConsoleTraceExporter();
            this.traceExporter = jdbc == null ? console : new CompositeTraceExporter(jdbc, console);
        } else {
            this.traceExporter = jdbc;
        }
        try {
            this.captureSink = new PerRunJsonlCaptureSink(Path.of(captureDir));
        } catch (Exception exception) {
            throw new IllegalStateException("cannot initialize agent capture dir: " + captureDir, exception);
        }
        // H1: durable outer loop. The harness owns Execution/lease/wait/checkpoint
        // lifecycle in ai4j_harness_*; the gateway itself is the execution adapter.
        this.harness = AgentHarness.builder()
                .executionAdapter(this)
                .persistence(HarnessPersistence.jdbc(dataSource, StudioHarnessSliceSupport.HARNESS_ID))
                .actor(HarnessActor.agent(StudioHarnessSliceSupport.HARNESS_ID))
                .build();
    }

    @PreDestroy
    void shutdown() {
        if (harness != null) {
            harness.close();
        }
    }

    void sessionStore(AgentSessionStore store) {
        this.sessionStore = store;
    }

    /** Catalog metadata pricing block: {"pricing":{"inputPerMillion":..,"outputPerMillion":..,"currency":..}} */
    private TracePricing resolvePricing(String modelId) {
        if (modelId == null || modelCatalogDao == null) return new TracePricing(null, null, null);
        return pricingByModel.computeIfAbsent(modelId, id -> {
            try {
                String metadata = modelCatalogDao.findMetadataJson(id);
                JsonNode pricing = metadata == null ? null : objectMapper.readTree(metadata).path("pricing");
                if (pricing.isMissingNode() || !pricing.isObject()) return new TracePricing(null, null, null);
                return new TracePricing(
                        pricing.path("inputPerMillion").isNumber() ? pricing.path("inputPerMillion").asDouble() : null,
                        pricing.path("outputPerMillion").isNumber() ? pricing.path("outputPerMillion").asDouble() : null,
                        pricing.path("currency").isTextual() ? pricing.path("currency").asText() : null);
            } catch (Exception exception) {
                return new TracePricing(null, null, null);
            }
        });
    }

    /**
     * Whether a catalog entry can actually be driven: the protocol needs a builder branch
     * and the provider needs a key. Callers should refuse the session rather than let every
     * turn degrade into the dial-tone fallback.
     */
    @Override
    public String unsupportedReason(String providerId, String protocolWire, String userId) {
        ModelProtocol protocol = ModelProtocol.fromWireOrNull(protocolWire);
        if (protocol == null) {
            return "unknown protocol: " + protocolWire;
        }
        if (!protocol.hasAgentGateway()) {
            return "protocol has no agent runtime yet: " + protocol.wireName();
        }
        if (resolveEndpoint(providerId, userId) == null) {
            return "no configured provider: " + providerId;
        }
        return null;
    }

    /**
     * DB provider takes precedence over yml. Yml/env fallback is only allowed when admin has
     * no row for this id; disabled/unusable DB rows hard-stop. An enabled user credential
     * overrides the channel key (and base_url when set); an unusable one hard-stops.
     */
    private Endpoint resolveEndpoint(String providerId, String userId) {
        if (providerResolver != null) {
            ProviderResolver.Lookup lookup = providerResolver.lookup(providerId, userId);
            ProviderResolver.ResolvedProvider db = lookup.usableOrNull();
            if (db != null) {
                return new Endpoint(db.baseUrl(), db.apiKey());
            }
            if (!lookup.allowsEnvFallback()) {
                return null;
            }
        }
        StudioLlmProperties.Provider yml = llmProperties.byId(providerId);
        if (yml != null && yml.getApiKey() != null && !yml.getApiKey().isBlank()) {
            return new Endpoint(yml.getBaseUrl(), yml.getApiKey());
        }
        return null;
    }

    private record Endpoint(String baseUrl, String apiKey) { }

    @Override
    public AgentRuntimePort.AgentResult chat(AgentRuntimePort.ChatRequest request,
                                             Consumer<AgentRuntimePort.AgentStreamEvent> listener) {
        ProviderRoute route = resolveRoute(request.providerId(), request.modelId(), request.protocol(), request.userId());
        Agent agent = agentsByRoute.computeIfAbsent(route.cacheKey(), key -> buildAgent(route));
        List<String> selectedSkillNames = request.selectedSkillNames() == null
                ? List.of() : List.copyOf(request.selectedSkillNames());
        AgentListener ai4jListener = listener == null ? null : event -> forward(event, listener);
        Map<String, Object> requestMeta = new LinkedHashMap<>();
        // 宿主 run/session id 注入 ai4j 事件关联键（#264 消费方对齐 agent_run）
        if (request.runId() != null && !request.runId().isBlank()) {
            requestMeta.put(AgentRequest.METADATA_KEY_RUN_ID, request.runId());
        }
        if (request.sessionId() != null && !request.sessionId().isBlank()) {
            requestMeta.put(AgentRequest.METADATA_KEY_SESSION_ID, request.sessionId());
        }
        AgentRequest agentRequest = AgentRequest.builder()
                .input(request.userText())
                .selectedSkills(selectedSkillNames)
                .metadata(requestMeta.isEmpty() ? null : requestMeta)
                .build();

        String scopeKey = request.sessionId();
        liveSlices.put(scopeKey, new StudioHarnessSliceSupport.LiveSlice(
                request, agent, route.protocol(), ai4jListener));
        try {
            WaitRecord openWait = StudioHarnessSliceSupport.findOpenResumableWait(
                    harness.getGateway(), scopeKey);
            HarnessRunResult result;
            if (openWait == null) {
                result = harness.run(newRunRequest(request, agentRequest, scopeKey));
            } else if (openWait.getType() == WaitType.APPROVAL) {
                // An APPROVAL wait is only resolvable by its own durable decision;
                // a plain user message must never deliver into it.
                Map<String, Object> delivery = request.waitDelivery();
                if (delivery == null
                        || !openWait.getWaitId().equals(String.valueOf(delivery.get("waitId")))) {
                    throw new IllegalStateException(
                            "pending approval wait requires its own decision: " + openWait.getWaitId());
                }
                result = harness.deliver(openWait.getWaitId(), delivery);
            } else {
                result = harness.deliver(openWait.getWaitId(), request.userText());
            }
            return StudioHarnessSliceSupport.mapResult(result, harness.getGateway());
        } catch (AgentRuntimePort.AgentUserInputRequiredException
                 | AgentRuntimePort.AgentApprovalRequiredException pause) {
            throw pause;
        } catch (RuntimeException ex) {
            throw ex instanceof IllegalStateException illegal ? illegal
                    : new IllegalStateException("agent runtime failed", ex);
        } finally {
            liveSlices.remove(scopeKey);
        }
    }

    private HarnessRunRequest newRunRequest(AgentRuntimePort.ChatRequest request,
                                            AgentRequest agentRequest,
                                            String scopeKey) {
        String taskKey = StudioHarnessSliceSupport.TASK_PREFIX + request.sessionId();
        if (harness.getGateway().getTask(taskKey) == null) {
            harness.getGateway().createTask(HarnessTaskSpec.builder()
                    .taskId(taskKey)
                    .scopeKey(scopeKey)
                    .title("studio agent session " + request.sessionId())
                    .idempotencyKey("task:" + taskKey)
                    .build());
        }
        return HarnessRunRequest.builder()
                .taskId(taskKey)
                .scopeKey(scopeKey)
                .sessionId(request.sessionId())
                .agentRequest(agentRequest)
                .idempotencyKey("turn:" + request.runId())
                .build();
    }

    @Override
    public String getAdapterType() {
        return StudioHarnessSliceSupport.ADAPTER_TYPE;
    }

    @Override
    public HarnessExecutionAdapterSession open(HarnessExecutionContext context,
                                               HarnessRunBudget budget,
                                               HarnessAdapterState previousState) {
        StudioHarnessSliceSupport.LiveSlice slice = liveSlices.get(context.getSessionId());
        // H2: no in-flight turn owns this session — rebuild from the durable snapshot.
        boolean recovered = slice == null;
        if (recovered) {
            slice = recoverSlice(context, previousState);
        }
        return new StudioHarnessSliceSupport.SliceSession(
                slice, openAi4jSession(slice, recovered), captureSink);
    }

    /** Credentials are re-resolved for the snapshot's owner; no secret is persisted. */
    private StudioHarnessSliceSupport.LiveSlice recoverSlice(HarnessExecutionContext context,
                                                           HarnessAdapterState state) {
        StudioHarnessSliceSupport.RecoveredSlice recovered =
                StudioHarnessSliceSupport.parseRecoveryState(state, context.getSessionId());
        ProviderRoute route = resolveRoute(recovered.providerId(), recovered.modelId(), recovered.protocolWire(), recovered.userId());
        Agent agent = agentsByRoute.computeIfAbsent(route.cacheKey(), key -> buildAgent(route));
        return new StudioHarnessSliceSupport.LiveSlice(
                recovered.toChatRequest(), agent, recovered.protocol(), null);
    }

    @Override
    public HarnessAdapterDelivery applyDelivery(HarnessAdapterState state,
                                                WaitRecord wait,
                                                Object input) {
        // USER_INPUT waits resume with the delivered value as the next slice input.
        // APPROVAL waits carry no user text; instead the suspended call's durable
        // tool output is rewritten to the granted/denied marker so the resumed
        // slice re-invokes (or abandons) the gated tool.
        if (wait != null && wait.getType() == WaitType.APPROVAL) {
            boolean approved = input instanceof Map<?, ?> map
                    && Boolean.TRUE.equals(map.get("approved"));
            String deliveryJson;
            try {
                deliveryJson = objectMapper.writeValueAsString(input);
            } catch (Exception exception) {
                deliveryJson = String.valueOf(input);
            }
            boolean patched = StudioHarnessSliceSupport.patchApprovalToolOutput(
                    sessionStore, state, wait, approved, deliveryJson);
            return HarnessAdapterDelivery.builder()
                    .state(state)
                    .replacedPendingResult(patched)
                    .build();
        }
        return HarnessAdapterDelivery.builder()
                .state(state)
                .replacedPendingResult(false)
                .build();
    }

    @Override
    public List<Map<String, Object>> listPendingApprovals(String sessionId) {
        return StudioHarnessSliceSupport.listPendingApprovals(harness.getGateway(), sessionId);
    }

    @Override
    public Map<String, Object> findApprovalWait(String sessionId, String waitId) {
        return StudioHarnessSliceSupport.findPendingApproval(harness.getGateway(), sessionId, waitId);
    }

    @Override
    public void cancelPendingApproval(String sessionId, String waitId) {
        // Scoping the lookup to the session keeps cross-session wait ids unusable.
        for (WaitRecord wait : harness.getGateway().listOpenWaitsInScope(sessionId)) {
            if (wait == null || wait.getType() != WaitType.APPROVAL
                    || !waitId.equals(wait.getWaitId())) {
                continue;
            }
            harness.getGateway().transitionTask(wait.getTaskId(), TaskStatus.CANCELLED,
                    "approval wait cancelled by user");
            return;
        }
    }

    private AgentSession openAi4jSession(StudioHarnessSliceSupport.LiveSlice slice,
                                         boolean requireExisting) {
        AgentRuntimePort.ChatRequest request = slice.request();
        Agent agent = slice.agent();
        AgentSession session;
        AgentSessionSnapshot existing = sessionStore.load(request.ai4jSessionId());
        if (requireExisting && existing == null) {
            // Recovery must never bootstrap an empty session over a missing durable one.
            throw new IllegalStateException(
                    "durable ai4j session missing for recovery: " + request.ai4jSessionId());
        }
        if (existing != null) {
            session = agent.resumeSession(request.ai4jSessionId());
        } else {
            Map<String, Object> attrs = new LinkedHashMap<>();
            attrs.put("userId", request.userId());
            attrs.put("workspaceId", request.workspaceId());
            attrs.put("sessionId", request.sessionId());
            attrs.put("modelId", request.modelId());
            attrs.put("providerId", request.providerId());
            attrs.put("protocol", slice.protocol());
            long now = System.currentTimeMillis();
            AgentSessionMetadata metadata = new AgentSessionMetadata(request.ai4jSessionId(), now, now, attrs);
            AgentSessionSnapshot bootstrap = new AgentSessionSnapshot(metadata, null, null);
            session = agent.newSession(bootstrap);
        }

        Object owner = session.getMetadata("userId");
        if (owner != null && !request.userId().equals(String.valueOf(owner))) {
            throw new IllegalStateException("ai4j session owner mismatch");
        }
        session.putMetadata("userId", request.userId());
        session.putMetadata("workspaceId", request.workspaceId());
        return session;
    }

    /** A broken SSE consumer must never abort the agent loop. */
    private static void forward(AgentEvent event, Consumer<AgentRuntimePort.AgentStreamEvent> listener) {
        AgentRuntimePort.AgentStreamEvent mapped = Ai4jAgentEventBridge.map(event);
        if (mapped == null) return;
        try {
            listener.accept(mapped);
        } catch (Exception ignored) {
            // drop the event; the run result is still delivered at turn end
        }
    }

    private Agent buildAgent(ProviderRoute route) {
        AgentBuilder transport = switch (route.protocol()) {
            case ANTHROPIC_MESSAGES -> Agents.react().anthropicMessages(route.apiKey(), route.baseUrl());
            case OPENAI_CHAT_COMPLETIONS -> Agents.react().openAiChat(route.apiKey(), route.baseUrl());
            default -> throw new IllegalStateException("no agent transport for protocol: " + route.protocol().wireName());
        };
        AgentBuilder builder = transport;
        if (skillResolver != null) builder.skillResolver(skillResolver);
        if (traceConfig != null) builder.traceConfig(traceConfig);
        if (traceExporter != null) builder.traceExporter(traceExporter);
        if (captureSink != null) builder.capture(captureSink);
        return builder
                .model(route.modelId())
                .systemPrompt(
                        "你是知影创作工作台的 Root 创作 Agent，服务短剧/分镜/资产一致性。"
                                + "你的核心职责是帮用户把创意落地为画布操作和生成任务，而不是长篇大论。"
                                + "\n\n工具使用规则（优先级从高到低）："
                                + "\n1. 用户明确要求生成（包含「生成」「视频」「图片」「调用 request_generation」等关键词）时"
                                + "→ 立即调用 request_generation，不要先给建议或规划。用户已经给了参数就直接执行。"
                                + "\n2. 用户要求添加/修改/删除/连接/选中画布元素时 → 调用 workspace_propose_ops 提议操作"
                                + "（kind 词表：add-node、update-node、delete-node、connect-nodes、select-nodes）。"
                                + "\n3. 缺少关键参数无法安全执行时 → 调用 ask_user：用 questions 数组拆成 1-4 个独立小问题，"
                                + "每题一句话、带 2-4 个简短 choices（需要多选加 multiple:true，可给 defaultChoice）；"
                                + "禁止把问题清单或编号列表塞进 question 文本。"
                                + "\n4. 只有在用户要求创意建议、剧本规划等纯文本场景 → 才用文字回复。"
                                + "\n\n禁止：用户要求生成时回长文本建议；谎称已执行操作（工具只提议，由宿主应用）。"
                                + "\n可用工具：ask_user、workspace_get_summary、workspace_propose_ops、list_models、request_generation。"
                )
                .instructions(
                        "Use workspace_get_summary before proposing ops when a snapshot exists. "
                                + "Prefer ask_user when a missing choice blocks a safe action. "
                                + "Keep final answers concise."
                )
                .toolRegistry(new StaticToolRegistry(HostStudioToolExecutor.allToolSpecs()))
                .toolExecutor(new HostStudioToolExecutor(objectMapper) {
                    @Override
                    public String execute(io.github.lnyocly.ai4j.agent.tool.AgentToolCall call) throws Exception {
                        try {
                            return super.execute(call);
                        } catch (AgentRuntimePort.AgentUserInputRequiredException ask) {
                            // #262: 走 ai4j 控制流通道（executeTool 白名单），携带信封原样抛给宿主。
                            throw new io.github.lnyocly.ai4j.agent.control.AgentHostInputException(
                                    ask.getMessage(), ask.getRequestEnvelope(), ask);
                        }
                    }
                })
                // 不设 codeExecutor 时 ai4j 默认建 GraalVM polyglot 执行器，classpath 缺
                // org.graalvm.polyglot 会 NoClassDefFoundError 杀死 agent 线程；产品也不开
                // LLM 跑代码，这里显式注入禁用实现。
                .codeExecutor(request -> { throw new UnsupportedOperationException("code execution disabled"); })
                .memorySupplier(InMemoryAgentMemory::new)
                .sessionStore(sessionStore)
                .maxOutputTokens(1024)
                .build();
    }

    /** Routes off the catalog's providerId/protocol; the model id is never pattern-matched. */
    private ProviderRoute resolveRoute(String providerId, String modelId, String protocolWire, String userId) {
        String reason = unsupportedReason(providerId, protocolWire, userId);
        if (reason != null) {
            throw new IllegalStateException(reason);
        }
        Endpoint endpoint = resolveEndpoint(providerId, userId);
        ModelProtocol protocol = ModelProtocol.fromWireOrNull(protocolWire);
        return new ProviderRoute(
                providerId,
                modelId,
                protocol,
                normalizeHost(endpoint.baseUrl(), protocol),
                endpoint.apiKey()
        );
    }

    private static String normalizeHost(String baseUrl, ModelProtocol protocol) {
        if (baseUrl == null || baseUrl.isBlank()) {
            return protocol == ModelProtocol.OPENAI_CHAT_COMPLETIONS
                    ? "https://api.openai.com/v1/"
                    : "https://api.anthropic.com/";
        }
        return baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
    }

    /**
     * Cache key includes a digest of the effective key material so a BYOK user never reuses
     * an agent instance built with another user's (or the platform's) credential.
     */
    private record ProviderRoute(String providerId, String modelId, ModelProtocol protocol, String baseUrl, String apiKey) {
        String cacheKey() {
            return providerId + "|" + protocol.wireName() + "|" + modelId + "|" + baseUrl + "|" + keyDigest(apiKey);
        }

        private static String keyDigest(String apiKey) {
            if (apiKey == null || apiKey.isBlank()) return "none";
            try {
                byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                        .digest(apiKey.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                return java.util.HexFormat.of().formatHex(digest, 0, 8);
            } catch (java.security.NoSuchAlgorithmException e) {
                throw new IllegalStateException(e);
            }
        }
    }
}
