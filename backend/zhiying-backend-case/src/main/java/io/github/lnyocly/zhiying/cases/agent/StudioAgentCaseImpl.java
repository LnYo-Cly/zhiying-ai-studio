package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.agent.dto.AgentMessageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentRunResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentSessionResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentUsageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AskUserAnswerRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.OpenSessionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.cases.billing.ByokCatalogScope;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentSendRateLimitPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentAskUserRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.AgentPermissionMode;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
@Service
public class StudioAgentCaseImpl implements IStudioAgentCase {

    private final CurrentUserPort currentUser;
    private final AgentSessionRepository sessions;
    private final AgentMessageRepository messages;
    private final AgentRunRepository runs;
    private final AgentAskUserRepository asks;
    private final ModelCatalogRepository modelCatalog;
    private final UserProviderCredentialRepository userCredentials;
    private final AgentRuntimePort reactGateway;
    private final GenerationTaskCaseImpl generationTaskService;
    private final CreditCaseImpl creditService;
    private final SubscriptionCaseImpl subscriptionService;
    private final StudioAgentSkillSelection skillSelection;
    private final StudioAgentPayloadMapper payloads;
    private final StudioAgentUsageReader usage;
    private final StudioAgentTurnRunner turnRunner;
    private final StudioAgentApprovalSupport approvals;
    private final StudioAgentAsyncSupport asyncOps;
    private final AgentRunEventBus bus;
    private final StudioAgentSendAdmission sendAdmission;
    private final ProjectAccessGuard accessGuard;
    // JDK 25 virtual threads: agent turns spend most time awaiting LLM/tool HTTP I/O,
    // removing the fixed 4-thread concurrency ceiling without OS thread overhead.
    private final ExecutorService turnExecutor = Executors.newThreadPerTaskExecutor(
            Thread.ofVirtual().name("agent-turn-", 1).factory());

    @Autowired
    public StudioAgentCaseImpl(
            CurrentUserPort currentUser,
            AgentSessionRepository sessions,
            AgentMessageRepository messages,
            AgentRunRepository runs,
            AgentAskUserRepository asks,
            ModelCatalogRepository modelCatalog,
            UserProviderCredentialRepository userCredentials,
            AgentDialTonePort dialTone,
            AgentRuntimePort reactGateway,
            GenerationTaskCaseImpl generationTaskService,
            CreditCaseImpl creditService,
            SubscriptionCaseImpl subscriptionService,
            StudioAgentSkillSelection skillSelection,
            AgentRunEventBus bus,
            AgentApprovalResolutionRepository resolutions,
            ObjectMapper objectMapper,
            AgentSendRateLimitPort sendRateLimit,
            StorageService storage,
            AssetRepository assets,
            io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentProjectMemoryExtractionPort projectMemory,
            io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchCase batchCase,
            ProjectAccessGuard accessGuard
    ) {
        this.currentUser = currentUser;
        this.accessGuard = accessGuard;
        this.sendAdmission = new StudioAgentSendAdmission(sendRateLimit, currentUser,
                reactGateway, modelCatalog, userCredentials, creditService);
        this.sessions = sessions;
        this.messages = messages;
        this.runs = runs;
        this.asks = asks;
        this.modelCatalog = modelCatalog;
        this.userCredentials = userCredentials;
        this.reactGateway = reactGateway;
        this.generationTaskService = generationTaskService;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
        this.skillSelection = skillSelection;
        this.payloads = new StudioAgentPayloadMapper(objectMapper);
        this.usage = new StudioAgentUsageReader(currentUser, sessions, messages, creditService, payloads);
        this.bus = bus == null ? new AgentRunEventBus() : bus;
        this.turnRunner = new StudioAgentTurnRunner(sessions, messages, runs, asks, dialTone,
                reactGateway, creditService, payloads, this.bus,
                new AgentAttachmentContext(storage, assets, modelCatalog), projectMemory);
        this.approvals = new StudioAgentApprovalSupport(messages, runs, resolutions, reactGateway,
                generationTaskService, creditService, modelCatalog, userCredentials, skillSelection, payloads,
                this.turnRunner, this::submitTurn, batchCase, new StudioAgentActionPolicy(accessGuard));
        this.asyncOps = new StudioAgentAsyncSupport(sessions, runs, reactGateway, modelCatalog,
                userCredentials, payloads, this.turnRunner, this.bus, this::submitTurn);
    }

    public StudioAgentCaseImpl(
            CurrentUserPort currentUser,
            AgentSessionRepository sessions,
            AgentMessageRepository messages,
            AgentRunRepository runs,
            AgentAskUserRepository asks,
            ModelCatalogRepository modelCatalog,
            AgentDialTonePort dialTone,
            AgentRuntimePort reactGateway,
            GenerationTaskCaseImpl generationTaskService,
            CreditCaseImpl creditService,
            SubscriptionCaseImpl subscriptionService,
            ObjectMapper objectMapper
    ) {
        this(currentUser, sessions, messages, runs, asks, modelCatalog, null, dialTone, reactGateway,
                generationTaskService, creditService, subscriptionService, null, null, null, objectMapper, null,
                null, null, null, null, null);
    }
    @PreDestroy
    void shutdown() {
        turnExecutor.shutdownNow();
    }
    public List<ModelCatalogItemResponseDTO> listModels(String modality) {
        List<Map<String, Object>> rows = modelCatalog.listEnabled(modality);
        String userId = currentUser.userId();
        Set<String> configured = byokConfiguredPlatforms(userId);
        if (configured.isEmpty()) return rows.stream().map(payloads::toModel).toList();
        Set<String> covered = sendAdmission.byokPlatforms(userId);
        Map<String, Set<String>> routePlatforms = modelCatalog.enabledRoutePlatformCodes();
        return rows.stream().map(row -> payloads.toModel(markByok(row, routePlatforms, configured, covered))).toList();
    }
    /** 用户已配置 BYOK 凭据的平台集（含停用行，常驻判据）。 */
    private Set<String> byokConfiguredPlatforms(String userId) {
        return userCredentials == null ? Set.of() : userCredentials.configuredPlatformCodes(userId);
    }

    /**
     * BYOK 派生覆盖（dec_5AD7D15A）：同一 modelId 归入用户域（catalogScope=user）。
     * 常驻判据是凭据存在性（configured），credentialReady 再看启用态（covered）：
     * 停用/缺失时条目仍可见但不可选，选择面引导去设置页。
     */
    private Map<String, Object> markByok(Map<String, Object> row, Map<String, Set<String>> routePlatforms,
                                         Set<String> configured, Set<String> covered) {
        Object id = row.get("id");
        String modelId = id == null ? null : String.valueOf(id);
        if (!ByokCatalogScope.resident(modelId, routePlatforms, configured)) {
            return row;
        }
        row.put("credentialReady", ByokCatalogScope.userScoped(modelId, routePlatforms, covered));
        Object raw = row.get("metadataJson");
        Map<String, Object> metadata = new LinkedHashMap<>();
        if (raw instanceof Map<?, ?> map) {
            map.forEach((key, value) -> metadata.put(String.valueOf(key), value));
        } else if (raw != null) {
            metadata.putAll(payloads.readJson(String.valueOf(raw)));
        }
        metadata.put("catalogScope", ByokCatalogScope.USER_SCOPE);
        row.put("metadataJson", payloads.writeJson(metadata));
        return row;
    }

    @Transactional
    public AgentSessionResponseDTO openSession(OpenSessionRequestDTO request) {
        String projectId = StudioAgentSendAdmission.validateSessionProject(request, accessGuard);
        String userId = currentUser.userId();
        List<String> requestedSkillIds = skillSelection == null ? List.of() : skillSelection.validate(request.selectedSkillIds());
        AgentPermissionMode permissionMode = AgentPermissionMode.fromWire(request.permissionMode());
        AgentSessionEntity existing = sessions.findActive(userId, request.workspaceId());
        if (existing != null) {
            if (request.selectedSkillIds() != null) saveSelectedSkillIds(existing, requestedSkillIds);
            if (request.permissionMode() != null) savePermissionMode(existing, permissionMode);
            return payloads.toSession(existing);
        }

        String modelId = payloads.blankTo(request.modelId(), "agnes-2.5-flash");
        Map<String, Object> model = modelCatalog.findById(modelId);
        if (model == null || !payloads.asBool(model.get("enabled"))) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "MODEL_DISABLED", "model not available: " + modelId, false);
        }
        // BYOK 常驻条目凭据未就绪：不允许以平台计费静默回落开新会话。
        StudioAgentByokGuard.requireReady(userId, modelId, modelCatalog, userCredentials);
        // `enabled` alone is not enough: the catalog holds provider_native video/image rows and
        // protocols with no runtime. Opening a session on those would fail every single turn.
        String unsupported = reactGateway.unsupportedReason(
                String.valueOf(model.get("providerId")),
                String.valueOf(model.get("protocol")),
                userId
        );
        if (unsupported != null) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "MODEL_PROTOCOL_UNSUPPORTED",
                    "model cannot run the studio agent: " + modelId + " (" + unsupported + ")", false);
        }
        // Tier gating: free users cannot use premium-only models.
        subscriptionService.requireModelAccess(userId,
                String.valueOf(model.get("minModelTier")), modelId);

        Instant now = Instant.now();
        AgentSessionEntity entity = new AgentSessionEntity();
        entity.setId(payloads.id("ses"));
        entity.setUserId(userId);
        entity.setWorkspaceId(request.workspaceId());
        entity.setProjectId(projectId);
        entity.setTitle(payloads.blankTo(request.title(), "创作会话"));
        entity.setStatus("active");
        entity.setProviderId(String.valueOf(model.get("providerId")));
        entity.setModelId(String.valueOf(model.get("id")));
        entity.setProtocol(String.valueOf(model.get("protocol")));
        entity.setAi4jSessionId("ai4j_" + entity.getId());
        Map<String, Object> sessionMetadata = new HashMap<>();
        sessionMetadata.put("selectedSkillIds", requestedSkillIds);
        sessionMetadata.put("permissionMode", permissionMode.wireValue());
        entity.setMetadataJson(payloads.writeJson(sessionMetadata));
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        sessions.insert(entity);
        return payloads.toSession(entity);
    }

    public List<AgentSessionResponseDTO> listSessions(String workspaceId) {
        return sessions.listByWorkspace(currentUser.userId(), workspaceId).stream().map(payloads::toSession).toList();
    }

    public AgentSessionResponseDTO getSession(String sessionId) {
        return payloads.toSession(requireOwnedSession(sessionId));
    }

    @Transactional
    public AgentSessionResponseDTO archiveSession(String sessionId) {
        AgentSessionEntity entity = requireOwnedSession(sessionId);
        Instant now = Instant.now();
        sessions.updateStatus(entity.getId(), entity.getUserId(), "archived", now);
        entity.setStatus("archived");
        entity.setUpdatedAt(now);
        return payloads.toSession(entity);
    }

    @Transactional
    public AgentSessionResponseDTO restoreSession(String sessionId) {
        AgentSessionEntity entity = requireOwnedSession(sessionId);
        Instant now = Instant.now();
        sessions.updateStatus(entity.getId(), entity.getUserId(), "active", now);
        entity.setStatus("active");
        entity.setUpdatedAt(now);
        return payloads.toSession(entity);
    }

    @Override
    @Transactional
    public AgentSessionResponseDTO renameSession(String sessionId, String title) {
        AgentSessionEntity entity = requireOwnedSession(sessionId);
        String next = title == null ? "" : title.trim().replaceAll("\\s+", " ");
        if (next.isEmpty()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_TITLE", "title required", false);
        }
        if (next.length() > 64) next = next.substring(0, 64);
        Instant now = Instant.now();
        sessions.updateTitle(entity.getId(), entity.getUserId(), next, now);
        entity.setTitle(next);
        entity.setUpdatedAt(now);
        return payloads.toSession(entity);
    }

    public List<AgentMessageResponseDTO> listMessages(String sessionId) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        List<AgentMessageEntity> rows = messages.listBySession(session.getId(), session.getUserId());
        Map<String, Long> charged = usage.creditsByRun(rows);
        return rows.stream()
                .map(row -> payloads.toMessage(row, charged.get(usage.runId(row))))
                .toList();
    }

    /** 会话累计用量与最近一回合（Y3-PR1）：属主校验沿用 requireOwnedSession 模式。 */
    public AgentUsageResponseDTO getUsage(String sessionId) {
        return usage.usage(sessionId);
    }

    /**
     * Async sendMessage (contract §10.3): validate, persist the user message and a queued run,
     * then return immediately with the stream URL. The agent loop runs on {@link #turnExecutor}
     * and all further results arrive via SSE.
     */
    @Transactional
    public SendMessageResponseDTO sendMessage(String sessionId, SendMessageRequestDTO request) {
        String text = StudioAgentSendAdmission.validateMessageText(request);
        sendAdmission.checkSendRate();
        AgentSessionEntity session = requireOwnedSession(sessionId);
        int chatCost = sendAdmission.checkSession(session);
        List<String> selectedSkillIds = request.selectedSkillIds() == null
                ? readSelectedSkillIds(session) : (skillSelection == null ? List.of() : skillSelection.validate(request.selectedSkillIds()));
        if (request.selectedSkillIds() != null) saveSelectedSkillIds(session, selectedSkillIds);
        if (request.permissionMode() != null) savePermissionMode(session, AgentPermissionMode.fromWire(request.permissionMode()));
        Instant now = Instant.now();

        Map<String, Object> userContent = new HashMap<>();
        userContent.put("text", text);
        if (request.attachments() != null) {
            userContent.put("attachments", request.attachments());
        }
        AgentMessageEntity userEntity = insertMessage(session, "user", userContent, null, null, now);
        maybeAutoTitle(session, text, now);

        AgentRunEntity run = new AgentRunEntity();
        run.setId(payloads.id("run"));
        run.setSessionId(session.getId());
        run.setUserId(session.getUserId());
        run.setStatus("queued");
        run.setTriggerKind(request.clientRequestId() != null && request.clientRequestId().startsWith("ask_user_")
                ? "resume_ask_user" : "user_message");
        run.setRequestJson(payloads.writeJson(Map.of(
                "text", text,
                "clientRequestId", request.clientRequestId() == null ? "" : request.clientRequestId()
        )));
        run.setResultJson("{}");
        run.setStartedAt(now);
        runs.insert(run);

        List<String> runtimeSkillNames = skillSelection == null ? List.of() : skillSelection.runtimeNames(selectedSkillIds);
        submitTurn(() -> turnRunner.run(session, run, request, chatCost, runtimeSkillNames));

        return new SendMessageResponseDTO(
                payloads.toMessage(userEntity),
                payloads.toRun(run),
                "/api/v1/studio/agent/runs/" + run.getId() + "/events"
        );
    }

    /** Submit only after the request transaction commits, so the worker never updates an invisible row. */
    private void submitTurn(Runnable task) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    turnExecutor.execute(task);
                }
            });
        } else {
            turnExecutor.execute(task);
        }
    }

    public Map<String, Object> getRunEventBundle(String runId) {
        AgentRunEntity run = requireOwnedRun(runId);
        Map<String, Object> bundle = new HashMap<>();
        bundle.put("run", payloads.toRun(run));
        if ("waiting_user".equals(run.getStatus())) {
            AgentAskUserEntity ask = asks.findPendingByRunId(run.getId(), run.getUserId());
            if (ask != null) {
                bundle.put("askUser", payloads.toAskUser(ask));
            }
        } else if ("waiting_approval".equals(run.getStatus())) {
            Object waitId = payloads.readJson(run.getResultJson()).get("waitId");
            if (waitId != null) {
                Map<String, Object> approval = approvals.approvalView(run.getSessionId(), String.valueOf(waitId));
                if (approval != null) {
                    bundle.put("approval", approval);
                }
            }
        } else if ("waiting_async".equals(run.getStatus())) {
            Map<String, Object> parked = payloads.readJson(run.getResultJson());
            Map<String, Object> asyncOperation = new HashMap<>();
            asyncOperation.put("waitId", parked.get("waitId"));
            asyncOperation.put("taskId", parked.get("taskId") == null ? parked.get("operationId") : parked.get("taskId"));
            asyncOperation.put("batchId", parked.get("batchId"));
            bundle.put("asyncOperation", asyncOperation);
        }
        return bundle;
    }

    public List<Map<String, Object>> listPendingApprovals(String sessionId) {
        return approvals.listPendingApprovals(requireOwnedSession(sessionId));
    }

    @Override
    public Map<String, Object> listPendingAsync(String sessionId) {
        return asyncOps.pendingAsync(requireOwnedSession(sessionId));
    }

    public List<Map<String, Object>> listPendingAskUser(String sessionId) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        return asks.listPendingBySession(session.getId(), session.getUserId()).stream()
                .map(payloads::toAskUser)
                .toList();
    }

    public AgentRunResponseDTO getRun(String runId) {
        return payloads.toRun(requireOwnedRun(runId));
    }

    @Override
    public AgentRunResponseDTO findLatestOpenRun(String sessionId) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        AgentRunEntity run = runs.findLatestOpenBySession(session.getId(), session.getUserId());
        return run == null ? null : payloads.toRun(run);
    }

    @Override
    public AgentRunResponseDTO cancelRun(String runId) {
        AgentRunEntity run = requireOwnedRun(runId);
        // A parked run leaves a durable harness wait behind: cancel that wait first
        // so a later decision/delivery cannot resurrect a cancelled execution. The
        // session task is the cascade unit — the next turn mints a fresh task epoch.
        // The approval card payload is read before the harness-side cancel because
        // cancelled waits leave the open-wait view.
        String approvalWaitId = null;
        Map<String, Object> approvalWaitView = null;
        if ("waiting_approval".equals(run.getStatus()) || "waiting_async".equals(run.getStatus())) {
            Object waitId = payloads.readJson(run.getResultJson()).get("waitId");
            if (waitId != null) {
                if ("waiting_approval".equals(run.getStatus())) {
                    approvalWaitId = String.valueOf(waitId);
                    approvalWaitView = approvals.approvalView(run.getSessionId(), approvalWaitId);
                }
                reactGateway.cancelOpenWait(run.getSessionId(), String.valueOf(waitId));
                if ("waiting_async".equals(run.getStatus())) approvals.cancelBatchForRun(payloads.readJson(run.getResultJson()));
            }
        }
        Instant now = Instant.now();
        int updated = runs.cancelIfActive(run.getId(), run.getUserId(), now, "用户取消");
        if (updated == 1) {
            if (approvalWaitId != null) {
                approvals.recordCancellation(run, approvalWaitId, approvalWaitView);
            }
            bus.publish(run.getId(), "run.cancelled", Map.of("reason", "user"));
        }
        AgentRunEntity latest = runs.findById(run.getId());
        return payloads.toRun(latest == null ? run : latest);
    }

    /** Host-mediated ask-user answer：落库后 resume 一条 user 消息进 sendMessage。 */
    @Transactional
    public SendMessageResponseDTO answerAskUser(String askUserId, AskUserAnswerRequestDTO request) {
        if (request == null) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "answer request required", false);
        }
        String userId = currentUser.userId();
        AgentAskUserEntity ask = asks.findById(askUserId);
        if (ask == null || !userId.equals(ask.getUserId()) || !"pending".equals(ask.getStatus())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "ASK_USER_NOT_FOUND", "ask-user request not found", false);
        }
        AgentSessionEntity session = requireOwnedSession(ask.getSessionId());
        Instant now = Instant.now();
        var answers = StudioAgentAskUserSupport.normalizeAnswers(request);
        var packed = StudioAgentAskUserSupport.packAnswer(
                request, answers, StudioAgentAskUserSupport.questions(ask.getRequestJson(), payloads));
        ask.setAnswerJson(payloads.writeJson(packed.getKey()));
        ask.setStatus("answered");
        ask.setAnsweredAt(now);
        if (asks.answer(ask) != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ASK_USER_NOT_PENDING", "ask-user already answered", false);
        }
        return sendMessage(session.getId(), new SendMessageRequestDTO(packed.getValue(), null, "ask_user_" + askUserId));
    }

    /**
     * Deliver the user's decision into a durable APPROVAL wait (H3). Ownership is
     * verified here; the wait/tool-call contract and resume mechanics live in
     * {@link StudioAgentApprovalSupport}.
     */
    @Transactional
    public Map<String, Object> deliverApproval(String sessionId, String waitId,
                                               ApprovalDecisionRequestDTO request) {
        return approvals.deliverApproval(requireOwnedSession(sessionId), waitId, request);
    }

    @Override
    public Map<String, Object> quoteApproval(String sessionId, String waitId,
                                             io.github.lnyocly.zhiying.api.agent.dto.ApprovalQuoteRequestDTO request) {
        return approvals.quoteApproval(requireOwnedSession(sessionId), waitId, request);
    }

    /**
     * Generation-poller wake (H4): the task reached a terminal state; deliver its
     * result into the parked ASYNC_OPERATION wait so the same execution resumes.
     * Idempotent — a repeated delivery for a resolved wait is a no-op.
     */
    @Override
    @Transactional
    public boolean deliverAsyncOperationResult(String taskId, Map<String, Object> taskResult) {
        return asyncOps.deliverAsyncOperationResult(taskId, taskResult);
    }

    /** Zombie sweep (H4): reconcile runs stranded between wait delivery and resume. */
    @Override
    public int sweepStaleRuns() {
        return asyncOps.sweepStaleRuns();
    }

    private AgentRunEntity requireOwnedRun(String runId) {
        AgentRunEntity run = runs.findById(runId);
        if (run == null || !currentUser.userId().equals(run.getUserId())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "RUN_NOT_FOUND", "run not found", false);
        }
        return run;
    }

    private AgentMessageEntity insertMessage(AgentSessionEntity session, String role, Map<String, Object> content,
                                             Integer tokenIn, Integer tokenOut, Instant createdAt) {
        AgentMessageEntity entity = new AgentMessageEntity();
        entity.setId(payloads.id("msg"));
        entity.setSessionId(session.getId());
        entity.setUserId(session.getUserId());
        entity.setRole(role);
        entity.setContentJson(payloads.writeJson(content));
        entity.setTokenInput(tokenIn);
        entity.setTokenOutput(tokenOut);
        entity.setCreatedAt(createdAt);
        messages.insert(entity);
        return entity;
    }

    private AgentSessionEntity requireOwnedSession(String sessionId) {
        String userId = currentUser.userId();
        AgentSessionEntity entity = sessions.findById(sessionId);
        if (entity == null || !userId.equals(entity.getUserId())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "SESSION_NOT_FOUND", "session not found", false);
        }
        return entity;
    }

    String normalizeAssistantText(String raw) {
        return payloads.normalizeAssistantText(raw);
    }

    private List<String> readSelectedSkillIds(AgentSessionEntity session) {
        return skillSelection == null ? List.of() : skillSelection.read(session);
    }

    private void saveSelectedSkillIds(AgentSessionEntity session, List<String> skillIds) {
        if (skillSelection == null) return;
        String metadataJson = skillSelection.writeMetadata(session, skillIds);
        session.setMetadataJson(metadataJson);
        sessions.updateMetadataJson(session.getId(), session.getUserId(), metadataJson, Instant.now());
    }

    private void savePermissionMode(AgentSessionEntity session, AgentPermissionMode mode) {
        String metadataJson = StudioAgentPermission.write(payloads, session, mode);
        session.setMetadataJson(metadataJson);
        sessions.updateMetadataJson(session.getId(), session.getUserId(), metadataJson, Instant.now());
    }

    /** First real user turn renames placeholder session titles (创作会话 / 画布会话 / 新对话 / blank). */
    private void maybeAutoTitle(AgentSessionEntity session, String text, Instant now) {
        String current = session.getTitle() == null ? "" : session.getTitle().trim();
        if (!(current.isEmpty()
                || "创作会话".equals(current)
                || "画布会话".equals(current)
                || "新对话".equals(current))) {
            return;
        }
        String raw = text == null ? "" : text.trim().replaceAll("\\s+", " ");
        if (raw.isEmpty()) return;
        String title = raw.length() > 32 ? raw.substring(0, 32) : raw;
        sessions.updateTitle(session.getId(), session.getUserId(), title, now);
        session.setTitle(title);
        session.setUpdatedAt(now);
    }
}
