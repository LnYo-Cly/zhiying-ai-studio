package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.agent.dto.AgentMessageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentRunResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentSessionResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AskUserAnswerRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.OpenSessionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.ByokCatalogScope;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentAskUserRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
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
import java.util.concurrent.atomic.AtomicInteger;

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
    private final StudioAgentTurnRunner turnRunner;
    private final StudioAgentApprovalSupport approvals;
    private final StudioAgentAsyncSupport asyncOps;
    private final AgentRunEventBus bus;
    // ponytail: fixed 4 worker threads; size per deployment when chat concurrency demands it
    private final ExecutorService turnExecutor =
            Executors.newFixedThreadPool(4, runnable -> {
                Thread thread = new Thread(runnable, "agent-turn-" + THREAD_SEQ.incrementAndGet());
                thread.setDaemon(true);
                return thread;
            });
    private static final AtomicInteger THREAD_SEQ = new AtomicInteger();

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
            ObjectMapper objectMapper
    ) {
        this.currentUser = currentUser;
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
        this.bus = bus == null ? new AgentRunEventBus() : bus;
        this.turnRunner = new StudioAgentTurnRunner(sessions, messages, runs, asks, dialTone,
                reactGateway, creditService, payloads, this.bus);
        this.approvals = new StudioAgentApprovalSupport(messages, runs, resolutions, reactGateway,
                generationTaskService, creditService, modelCatalog, userCredentials, skillSelection, payloads,
                this.turnRunner, this::submitTurn);
        this.asyncOps = new StudioAgentAsyncSupport(sessions, runs, reactGateway, modelCatalog,
                payloads, this.turnRunner, this::submitTurn);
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
                generationTaskService, creditService, subscriptionService, null, null, null, objectMapper);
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
        Set<String> covered = byokPlatforms(userId);
        Map<String, Set<String>> routePlatforms = modelCatalog.enabledRoutePlatformCodes();
        return rows.stream().map(row -> payloads.toModel(markByok(row, routePlatforms, configured, covered))).toList();
    }

    /** 用户已启用 BYOK 凭据覆盖的平台集（credentialReady/计费判据）；测试构造允许 repo 为空。 */
    private Set<String> byokPlatforms(String userId) {
        return userCredentials == null ? Set.of() : userCredentials.enabledPlatformCodes(userId);
    }

    /** 用户已配置 BYOK 凭据的平台集（含停用行，常驻判据）。 */
    private Set<String> byokConfiguredPlatforms(String userId) {
        return userCredentials == null ? Set.of() : userCredentials.configuredPlatformCodes(userId);
    }

    /**
     * BYOK 派生覆盖（dec_5AD7D15A）：同一 modelId 归入用户域——metadata.catalogScope=user。
     * 常驻判据是凭据存在性（configured），credentialReady 再看启用态（covered）——
     * 凭据停用/缺失时条目仍在「我的模型」但不可选，选择面引导去设置页。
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
        String userId = currentUser.userId();
        List<String> requestedSkillIds = skillSelection == null ? List.of() : skillSelection.validate(request.selectedSkillIds());
        AgentSessionEntity existing = sessions.findActive(userId, request.workspaceId());
        if (existing != null) {
            if (request.selectedSkillIds() != null) {
                saveSelectedSkillIds(existing, requestedSkillIds);
            }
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
        entity.setProjectId(request.projectId());
        entity.setTitle(payloads.blankTo(request.title(), "创作会话"));
        entity.setStatus("active");
        entity.setProviderId(String.valueOf(model.get("providerId")));
        entity.setModelId(String.valueOf(model.get("id")));
        entity.setProtocol(String.valueOf(model.get("protocol")));
        entity.setAi4jSessionId("ai4j_" + entity.getId());
        entity.setMetadataJson(payloads.writeJson(Map.of("selectedSkillIds", requestedSkillIds)));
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
        return messages.listBySession(session.getId(), session.getUserId()).stream().map(payloads::toMessage).toList();
    }

    /**
     * Async sendMessage (contract §10.3): validate, persist the user message and a queued run,
     * then return immediately with the stream URL. The agent loop runs on {@link #turnExecutor}
     * and all further results arrive via SSE.
     */
    @Transactional
    public SendMessageResponseDTO sendMessage(String sessionId, SendMessageRequestDTO request) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        // A durable APPROVAL wait owns the execution: a fresh user message must never
        // be delivered into it. The wait resolves only through the approvals endpoint.
        if (!reactGateway.listPendingApprovals(session.getId()).isEmpty()) {
            throw new ApiProblem(HttpStatus.CONFLICT, "APPROVAL_PENDING",
                    "an approval is pending; approve or reject it before sending messages", false);
        }
        // A durable ASYNC_OPERATION wait owns the execution: the generation task is
        // still running and the poller will deliver its terminal result. A fresh
        // user message must never be delivered into that wait.
        if (reactGateway.findOpenAsyncWait(session.getId()) != null) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ASYNC_PENDING",
                    "a generation is still running; wait for it to finish or cancel the run", false);
        }
        List<String> selectedSkillIds = request.selectedSkillIds() == null
                ? readSelectedSkillIds(session) : (skillSelection == null ? List.of() : skillSelection.validate(request.selectedSkillIds()));
        if (request.selectedSkillIds() != null) saveSelectedSkillIds(session, selectedSkillIds);
        // 会话期间凭据被停用/删除 → 常驻条目回到未就绪态，计费前 fail-closed。
        StudioAgentByokGuard.requireReady(session.getUserId(), session.getModelId(), modelCatalog, userCredentials);
        // Chat turns cost credits (user-confirmed policy). The amount is small (1 per turn)
        // but without it, unlimited usage drains the API budget.
        int chatCost = modelCreditCost(session.getUserId(), session.getModelId());
        if (chatCost > 0 && creditService.balance(session.getUserId()) < chatCost) {
            throw new ApiProblem(HttpStatus.PAYMENT_REQUIRED, "INSUFFICIENT_CREDITS",
                    "积分不足，当前余额 " + creditService.balance(session.getUserId()) + "，需要 " + chatCost, false);
        }
        Instant now = Instant.now();

        Map<String, Object> userContent = new HashMap<>();
        userContent.put("text", request.text());
        if (request.attachments() != null) {
            userContent.put("attachments", request.attachments());
        }
        AgentMessageEntity userEntity = insertMessage(session, "user", userContent, null, null, now);
        maybeAutoTitle(session, request.text(), now);

        AgentRunEntity run = new AgentRunEntity();
        run.setId(payloads.id("run"));
        run.setSessionId(session.getId());
        run.setUserId(session.getUserId());
        run.setStatus("queued");
        run.setTriggerKind(request.clientRequestId() != null && request.clientRequestId().startsWith("ask_user_")
                ? "resume_ask_user" : "user_message");
        run.setRequestJson(payloads.writeJson(Map.of(
                "text", request.text(),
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
            asyncOperation.put("taskId", parked.get("taskId") == null
                    ? parked.get("operationId") : parked.get("taskId"));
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

    private AgentMessageEntity insertMessage(
            AgentSessionEntity session,
            String role,
            Map<String, Object> content,
            Integer tokenIn,
            Integer tokenOut,
            Instant createdAt
    ) {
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

    private int modelCreditCost(String userId, String catalogModelId) {
        if (catalogModelId == null || catalogModelId.isBlank()) return 1;
        Map<String, Object> model = modelCatalog.findById(catalogModelId);
        if (model == null) return 1;
        // BYOK：模型全部可服务渠道走用户密钥 → 平台侧不计积分。
        if (ByokCatalogScope.userScoped(catalogModelId, modelCatalog.enabledRoutePlatformCodes(),
                byokPlatforms(userId))) {
            return 0;
        }
        Object cost = model.get("creditCost");
        return cost instanceof Number n ? n.intValue() : 1;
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

    /**
     * First real user turn renames placeholder session titles so history is scannable.
     * Known placeholders: 创作会话 / 画布会话 / 新对话 (and blank).
     */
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
