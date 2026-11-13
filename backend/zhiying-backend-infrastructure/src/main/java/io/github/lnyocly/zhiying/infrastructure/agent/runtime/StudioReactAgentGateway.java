package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.AgentSession;
import io.github.lnyocly.ai4j.agent.event.AgentEvent;
import io.github.lnyocly.ai4j.agent.event.AgentListener;
import io.github.lnyocly.ai4j.agent.session.AgentSessionMetadata;
import io.github.lnyocly.ai4j.agent.session.AgentSessionSnapshot;
import io.github.lnyocly.ai4j.agent.session.AgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.JdbcAgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.JdbcAgentSessionStoreConfig;
import io.github.lnyocly.ai4j.agent.skill.AgentSkillResolver;
import io.github.lnyocly.ai4j.agent.util.AgentInputItem;
import io.github.lnyocly.ai4j.agent.AgentRequest;
import io.github.lnyocly.ai4j.agent.trace.CompositeTraceExporter;
import io.github.lnyocly.ai4j.agent.trace.ConsoleTraceExporter;
import io.github.lnyocly.ai4j.agent.trace.TraceConfig;
import io.github.lnyocly.ai4j.agent.trace.TraceExporter;
import io.github.lnyocly.ai4j.config.AnthropicConfig;
import io.github.lnyocly.ai4j.harness.AgentHarness;
import io.github.lnyocly.ai4j.harness.ExecutionRecord;
import io.github.lnyocly.ai4j.harness.ExecutionStatus;
import io.github.lnyocly.ai4j.harness.HarnessActor;
import io.github.lnyocly.ai4j.harness.HarnessAdapterDelivery;
import io.github.lnyocly.ai4j.harness.HarnessAdapterState;
import io.github.lnyocly.ai4j.harness.HarnessConflictException;
import io.github.lnyocly.ai4j.harness.HarnessContract;
import io.github.lnyocly.ai4j.harness.HarnessExecutionAdapter;
import io.github.lnyocly.ai4j.harness.HarnessExecutionAdapterSession;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.ai4j.harness.HarnessPersistence;
import io.github.lnyocly.ai4j.harness.HarnessRunBudget;
import io.github.lnyocly.ai4j.harness.HarnessRunRequest;
import io.github.lnyocly.ai4j.harness.HarnessRunResult;
import io.github.lnyocly.ai4j.harness.HarnessTaskSpec;
import io.github.lnyocly.ai4j.harness.TaskRecord;
import io.github.lnyocly.ai4j.harness.TaskStatus;
import io.github.lnyocly.ai4j.harness.WaitRecord;
import io.github.lnyocly.ai4j.harness.WaitType;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SerialTaskPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.WorkspaceDocumentPort;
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
    private final StudioAgentFactory factory;
    /** Per-turn live context keyed by zhiying session id; registered inside chat()/resumeExecution(). */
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
        this.factory = new StudioAgentFactory(llmProperties, providerResolver, objectMapper,
                this.skillResolver, modelCatalogDao,
                () -> this.sessionStore, () -> this.traceConfig,
                () -> this.traceExporter, () -> this.captureSink, skillCatalog);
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
                .pricingResolver(factory::resolvePricing)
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
        // P1 serial tasks: batch canvas proposes require a bound task (fail-closed
        // floor; episode attribution is enforced host-side in the tool executor).
        // No approval rule here — APPROVAL_GATED tools already converge on one
        // harness APPROVAL wait via the business-executor exception path, and a
        // contract rule would park before business validation (losing READ_ONLY
        // fast-fail). No review chain: episode verdicts stay lightweight (P3).
        this.harness = AgentHarness.builder()
                .executionAdapter(this)
                .persistence(HarnessPersistence.jdbc(dataSource, StudioHarnessSliceSupport.HARNESS_ID))
                .actor(HarnessActor.agent(StudioHarnessSliceSupport.HARNESS_ID))
                .contract(HarnessContract.builder()
                        .taskRequiredTool(HostStudioToolExecutor.WORKSPACE_PROPOSE_OPS)
                        .requiresApprovedReview(false)
                        .build())
                .build();
    }

    @PreDestroy
    void shutdown() {
        if (harness != null) {
            harness.close();
        }
    }

    /**
     * Host tool ports (P2 season tools, canvas read tools): setter + lazy proxies, because
     * the serial use case needs this gateway as its runtime port (constructor injection would cycle).
     */
    @Autowired(required = false)
    void hostToolPorts(@org.springframework.context.annotation.Lazy SerialTaskPort serial,
                       @org.springframework.context.annotation.Lazy WorkspaceDocumentPort documents) {
        factory.serialTasks(serial);
        factory.workspaceDocuments(documents);
    }

    void sessionStore(AgentSessionStore store) {
        this.sessionStore = store;
    }

    /**
     * Whether a catalog entry can actually be driven: the protocol needs a builder branch
     * and the provider needs a key. Callers should refuse the session rather than let every
     * turn degrade into the dial-tone fallback.
     */
    @Override
    public String unsupportedReason(String providerId, String protocolWire, String userId) {
        return factory.unsupportedReason(providerId, protocolWire, userId);
    }

    @Override
    public AgentRuntimePort.AgentResult chat(AgentRuntimePort.ChatRequest request,
                                             Consumer<AgentRuntimePort.AgentStreamEvent> listener) {
        StudioAgentFactory.ProviderRoute route =
                factory.resolveRoute(request.providerId(), request.modelId(), request.protocol(), request.userId());
        Agent agent = factory.agentFor(route);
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
                .input(agentInput(request))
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
            } else if (openWait.getType() == WaitType.APPROVAL
                    || openWait.getType() == WaitType.ASYNC_OPERATION) {
                // APPROVAL/ASYNC waits are only resolvable by their own durable
                // delivery; a plain user message must never deliver into them.
                Map<String, Object> delivery = request.waitDelivery();
                if (delivery == null
                        || !openWait.getWaitId().equals(String.valueOf(delivery.get("waitId")))) {
                    throw new IllegalStateException(
                            "pending " + openWait.getType() + " wait requires its own delivery: "
                                    + openWait.getWaitId());
                }
                result = harness.deliver(openWait.getWaitId(), delivery);
            } else {
                result = harness.deliver(openWait.getWaitId(), request.userText());
            }
            return StudioHarnessSliceSupport.mapResult(result, harness.getGateway());
        } catch (AgentRuntimePort.AgentUserInputRequiredException
                 | AgentRuntimePort.AgentApprovalRequiredException
                 | AgentRuntimePort.AgentAsyncOperationException pause) {
            throw pause;
        } catch (RuntimeException ex) {
            throw ex instanceof IllegalStateException illegal ? illegal
                    : new IllegalStateException("agent runtime failed", ex);
        } finally {
            liveSlices.remove(scopeKey);
        }
    }

    /** 纯文本输入保持 String；带附图时打成 ai4j 多模态 user 消息（input_text + input_image）。 */
    static Object agentInput(AgentRuntimePort.ChatRequest request) {
        List<String> images = request.userImageDataUris();
        if (images == null || images.isEmpty()) {
            return request.userText();
        }
        return AgentInputItem.message("user", request.userText(), images.toArray(String[]::new));
    }

    private HarnessRunRequest newRunRequest(AgentRuntimePort.ChatRequest request,
                                            AgentRequest agentRequest,
                                            String scopeKey) {
        // H4: a session's task is also the wait/execution cancellation unit, so a
        // cancelled task is terminal forever. Mint a fresh task epoch for the next
        // turn instead of leaving the session bricked after cancelRun.
        String taskKey = StudioHarnessSliceSupport.TASK_PREFIX + request.sessionId();
        TaskRecord existing = harness.getGateway().getTask(taskKey);
        if (existing != null && (existing.getStatus() == TaskStatus.CANCELLED
                || existing.getStatus() == TaskStatus.DONE)) {
            taskKey = taskKey + ":" + StudioHarnessSliceSupport.newWaitId().substring(5, 13);
            existing = null;
        }
        if (existing == null) {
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
                slice, openAi4jSession(slice, recovered), captureSink, context);
    }

    /** Credentials are re-resolved for the snapshot's owner; no secret is persisted. */
    private StudioHarnessSliceSupport.LiveSlice recoverSlice(HarnessExecutionContext context,
                                                           HarnessAdapterState state) {
        StudioHarnessSliceSupport.RecoveredSlice recovered =
                StudioHarnessSliceSupport.parseRecoveryState(state, context.getSessionId());
        StudioAgentFactory.ProviderRoute route = factory.resolveRoute(
                recovered.providerId(), recovered.modelId(), recovered.protocolWire(), recovered.userId());
        Agent agent = factory.agentFor(route);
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
            // taskId is host-internal (the executor reads it from grant.delivery to
            // bind the ASYNC wait). Leaking it into the marker lets the model skip
            // the required tool retry and answer "submitted" without ever parking.
            Object markerInput = input;
            if (input instanceof Map<?, ?> map && map.containsKey("taskId")) {
                Map<String, Object> sanitized = new java.util.LinkedHashMap<>();
                map.forEach((k, v) -> sanitized.put(String.valueOf(k), v));
                sanitized.remove("taskId");
                markerInput = sanitized;
            }
            String deliveryJson = stringifyDelivery(markerInput);
            boolean patched = StudioHarnessSliceSupport.patchApprovalToolOutput(
                    sessionStore, state, wait, approved, deliveryJson);
            return HarnessAdapterDelivery.builder()
                    .state(state)
                    .replacedPendingResult(patched)
                    .build();
        }
        if (wait != null && wait.getType() == WaitType.ASYNC_OPERATION) {
            // H4: the delivered terminal task result becomes the tool output the
            // resumed model reads; the wait itself records the delivery verbatim.
            boolean patched = StudioHarnessSliceSupport.patchAsyncToolOutput(
                    sessionStore, state, wait, stringifyDelivery(input));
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

    private String stringifyDelivery(Object input) {
        try {
            return objectMapper.writeValueAsString(input);
        } catch (Exception exception) {
            return String.valueOf(input);
        }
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
    public void cancelOpenWait(String sessionId, String waitId) {
        // Scoping the lookup to the session keeps cross-session wait ids unusable.
        // The session task is the only public cascade for wait+execution cancel;
        // the next turn mints a fresh task epoch (see newRunRequest).
        for (WaitRecord wait : harness.getGateway().listOpenWaitsInScope(sessionId)) {
            if (wait == null || !waitId.equals(wait.getWaitId())
                    || (wait.getType() != WaitType.APPROVAL
                    && wait.getType() != WaitType.ASYNC_OPERATION
                    && wait.getType() != WaitType.USER_INPUT)) {
                continue;
            }
            harness.getGateway().transitionTask(wait.getTaskId(), TaskStatus.CANCELLED,
                    "wait cancelled by user");
            return;
        }
    }

    @Override
    public Map<String, Object> findOpenAsyncWait(String sessionId) {
        return StudioHarnessSliceSupport.findOpenAsyncWait(harness.getGateway(), sessionId);
    }

    @Override
    public Map<String, Object> findAsyncWaitByOperationId(String operationId) {
        return StudioHarnessSliceSupport.findAsyncWaitByOperationId(harness.getGateway(), operationId);
    }

    @Override
    public String waitStatus(String sessionId, String waitId) {
        return StudioHarnessSliceSupport.waitStatus(harness.getGateway(), sessionId, waitId);
    }

    @Override
    public Map<String, Object> latestExecutionInfo(String sessionId) {
        return StudioHarnessSliceSupport.latestExecutionInfo(harness.getGateway(), sessionId);
    }

    /**
     * Re-drive the session's latest non-terminal harness execution (READY after a
     * delivered wait, or a crashed RUNNING whose lease expired). When the request
     * carries route info the live slice is registered so SSE/parts flow as in a
     * normal turn; a null providerId resumes headless via the recovered slice.
     */
    @Override
    public AgentRuntimePort.AgentResult resumeExecution(AgentRuntimePort.ChatRequest request,
                                                        Consumer<AgentRuntimePort.AgentStreamEvent> listener) {
        String scopeKey = request.sessionId();
        Map<String, Object> info = latestExecutionInfo(scopeKey);
        if (info == null || info.get("executionId") == null) {
            throw new IllegalStateException("no harness execution to resume for session " + scopeKey);
        }
        String status = String.valueOf(info.get("status"));
        if (!"READY".equals(status) && !"RUNNING".equals(status)) {
            throw new IllegalStateException(
                    "execution " + info.get("executionId") + " is not resumable: " + status);
        }
        boolean registered = false;
        if (request.providerId() != null && !request.providerId().isBlank()) {
            StudioAgentFactory.ProviderRoute route = factory.resolveRoute(
                    request.providerId(), request.modelId(), request.protocol(), request.userId());
            Agent agent = factory.agentFor(route);
            AgentListener ai4jListener = listener == null ? null : event -> forward(event, listener);
            liveSlices.put(scopeKey, new StudioHarnessSliceSupport.LiveSlice(
                    request, agent, route.protocol(), ai4jListener));
            registered = true;
        }
        try {
            HarnessRunResult result = harness.resume(String.valueOf(info.get("executionId")));
            return StudioHarnessSliceSupport.mapResult(result, harness.getGateway());
        } catch (HarnessConflictException conflict) {
            throw new AgentRuntimePort.ExecutionConflictException(conflict.getMessage());
        } catch (AgentRuntimePort.AgentUserInputRequiredException
                 | AgentRuntimePort.AgentApprovalRequiredException
                 | AgentRuntimePort.AgentAsyncOperationException pause) {
            throw pause;
        } catch (RuntimeException ex) {
            throw ex instanceof IllegalStateException illegal ? illegal
                    : new IllegalStateException("agent runtime failed", ex);
        } finally {
            if (registered) {
                liveSlices.remove(scopeKey);
            }
        }
    }

    /**
     * Reconcile an UNKNOWN execution (expired-lease zombie marked by claimExecution)
     * to a terminal/ready resolution. Scoped to the session owning the execution.
     */
    @Override
    public void reconcileExecution(String sessionId, String executionId, String resolution, String reason) {
        ExecutionRecord execution = harness.getGateway().getExecution(executionId);
        if (execution == null || !sessionId.equals(execution.getScopeKey())) {
            throw new IllegalStateException("execution not found in session scope: " + executionId);
        }
        harness.getGateway().reconcileExecution(executionId,
                ExecutionStatus.valueOf(resolution), reason, null, HarnessActor.system(HARNESS_ID_SYS));
    }

    @Override
    public Map<String, Object> ensureEpisodeTask(String projectId, int episodeIndex, String title, String brief,
                                                 String scopeKey) {
        return episodeHost().ensureEpisodeTask(projectId, episodeIndex, title, brief, scopeKey);
    }

    @Override
    public Map<String, Object> getEpisodeTask(String episodeTaskId) {
        return episodeHost().getEpisodeTask(episodeTaskId);
    }

    @Override
    public Map<String, Object> ensureSeasonTask(String projectId, Map<String, Object> season, String scopeKey) {
        return episodeHost().ensureSeasonTask(projectId, season, scopeKey);
    }

    @Override
    public Map<String, Object> getSeasonTask(String projectId) {
        return episodeHost().getSeasonTask(projectId);
    }

    @Override
    public List<Map<String, Object>> listEvidence(int limit) {
        return episodeHost().listEvidence(limit);
    }

    @Override
    public Map<String, Object> applyEpisodeEvent(String episodeTaskId, String event,
                                                 Map<String, Object> patch) {
        return episodeHost().applyEpisodeEvent(episodeTaskId, event, patch);
    }

    @Override
    public void recordEpisodeEvidence(String episodeTaskId, String evidenceId,
                                       Map<String, Object> evidence) {
        episodeHost().recordEpisodeEvidence(episodeTaskId, evidenceId, evidence);
    }

    @Override
    public List<Map<String, Object>> listEpisodeTasks(String projectId) {
        return episodeHost().listEpisodeTasks(projectId);
    }

    private StudioEpisodeTaskHost episodeHost() {
        return new StudioEpisodeTaskHost(harness.getGateway(), objectMapper);
    }

    private static final String HARNESS_ID_SYS = StudioHarnessSliceSupport.HARNESS_ID;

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

}
