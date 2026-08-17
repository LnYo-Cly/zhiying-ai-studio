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
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentAskUserRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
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
    private final AgentRuntimePort reactGateway;
    private final GenerationTaskCaseImpl generationTaskService;
    private final CreditCaseImpl creditService;
    private final SubscriptionCaseImpl subscriptionService;
    private final StudioAgentSkillSelection skillSelection;
    private final StudioAgentPayloadMapper payloads;
    private final StudioAgentTurnRunner turnRunner;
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
            AgentDialTonePort dialTone,
            AgentRuntimePort reactGateway,
            GenerationTaskCaseImpl generationTaskService,
            CreditCaseImpl creditService,
            SubscriptionCaseImpl subscriptionService,
            StudioAgentSkillSelection skillSelection,
            AgentRunEventBus bus,
            ObjectMapper objectMapper
    ) {
        this.currentUser = currentUser;
        this.sessions = sessions;
        this.messages = messages;
        this.runs = runs;
        this.asks = asks;
        this.modelCatalog = modelCatalog;
        this.reactGateway = reactGateway;
        this.generationTaskService = generationTaskService;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
        this.skillSelection = skillSelection;
        this.payloads = new StudioAgentPayloadMapper(objectMapper);
        this.bus = bus == null ? new AgentRunEventBus() : bus;
        this.turnRunner = new StudioAgentTurnRunner(sessions, messages, runs, asks, dialTone,
                reactGateway, creditService, payloads, this.bus);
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
        this(currentUser, sessions, messages, runs, asks, modelCatalog, dialTone, reactGateway,
                generationTaskService, creditService, subscriptionService, null, null, objectMapper);
    }

    @PreDestroy
    void shutdown() {
        turnExecutor.shutdownNow();
    }

    public List<ModelCatalogItemResponseDTO> listModels(String modality) {
        return modelCatalog.listEnabled(modality).stream().map(payloads::toModel).toList();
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

        String modelId = payloads.blankTo(request.modelId(), "minimax-m3");
        Map<String, Object> model = modelCatalog.findById(modelId);
        if (model == null || !payloads.asBool(model.get("enabled"))) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "MODEL_DISABLED", "model not available: " + modelId, false);
        }
        // `enabled` alone is not enough: the catalog holds provider_native video/image rows and
        // protocols with no runtime. Opening a session on those would fail every single turn.
        String unsupported = reactGateway.unsupportedReason(
                String.valueOf(model.get("providerId")),
                String.valueOf(model.get("protocol"))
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
        List<String> selectedSkillIds = request.selectedSkillIds() == null
                ? readSelectedSkillIds(session) : (skillSelection == null ? List.of() : skillSelection.validate(request.selectedSkillIds()));
        if (request.selectedSkillIds() != null) saveSelectedSkillIds(session, selectedSkillIds);
        // Chat turns cost credits (user-confirmed policy). The amount is small (1 per turn)
        // but without it, unlimited usage drains the API budget.
        int chatCost = modelCreditCost(session.getModelId());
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
        }
        return bundle;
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
        Instant now = Instant.now();
        int updated = runs.cancelIfActive(run.getId(), run.getUserId(), now, "用户取消");
        if (updated == 1) {
            bus.publish(run.getId(), "run.cancelled", Map.of("reason", "user"));
        }
        AgentRunEntity latest = runs.findById(run.getId());
        return payloads.toRun(latest == null ? run : latest);
    }

    /**
     * Host-mediated ask-user answer (ai4j-plugin-ask-user). Creates a resume run with user answer in history.
     */
    @Transactional
    public SendMessageResponseDTO answerAskUser(String askUserId, AskUserAnswerRequestDTO request) {
        String userId = currentUser.userId();
        AgentAskUserEntity ask = asks.findById(askUserId);
        if (ask == null || !userId.equals(ask.getUserId()) || !"pending".equals(ask.getStatus())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "ASK_USER_NOT_FOUND", "ask-user request not found", false);
        }
        AgentSessionEntity session = requireOwnedSession(ask.getSessionId());
        Instant now = Instant.now();

        Map<String, Object> answer = new HashMap<>();
        List<AskUserAnswerRequestDTO.AnswerItem> answers = request.answers() == null || request.answers().isEmpty()
                ? List.of(new AskUserAnswerRequestDTO.AnswerItem(
                        null,
                        request.optionId() == null ? null : List.of(request.optionId()),
                        request.freeText()))
                : request.answers();
        List<Map<String, Object>> questions = askQuestions(ask.getRequestJson());
        List<String> lines = new ArrayList<>();
        boolean legacySingle = answers.size() == 1 && answers.get(0).questionId() == null;
        if (legacySingle) {
            if (request.optionId() != null) answer.put("optionId", request.optionId());
            if (request.freeText() != null) answer.put("freeText", request.freeText());
        } else {
            List<Map<String, Object>> answerItems = new ArrayList<>();
            for (AskUserAnswerRequestDTO.AnswerItem item : answers) {
                Map<String, Object> entry = new LinkedHashMap<>();
                if (item.questionId() != null) entry.put("questionId", item.questionId());
                if (item.optionIds() != null) entry.put("optionIds", item.optionIds());
                if (item.freeText() != null) entry.put("freeText", item.freeText());
                answerItems.add(entry);
            }
            answer.put("answers", answerItems);
        }
        for (AskUserAnswerRequestDTO.AnswerItem item : answers) {
            lines.add(answerText(questions, item, !legacySingle));
        }
        ask.setAnswerJson(payloads.writeJson(answer));
        ask.setStatus("answered");
        ask.setAnsweredAt(now);
        int updated = asks.answer(ask);
        if (updated != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ASK_USER_NOT_PENDING", "ask-user already answered", false);
        }

        String text = String.join("\n", lines);
        if (text.isBlank()) text = "已回答";
        return sendMessage(session.getId(), new SendMessageRequestDTO(text, null, "ask_user_" + askUserId));
    }

    /** 兼容旧单题 requestJson（question/options 快照）与新 questions[] 结构。 */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> askQuestions(String requestJson) {
        Map<String, Object> request = payloads.readJson(requestJson);
        if (request.get("questions") instanceof List<?> list) {
            return (List<Map<String, Object>>) list;
        }
        Map<String, Object> single = new LinkedHashMap<>();
        single.put("question", request.get("question"));
        if (request.get("options") instanceof List<?> options) single.put("options", options);
        return List.of(single);
    }

    /** resume 文本：optionIds 解析回题面 label（多选用「、」连接），freeText 追加；多题时带题面前缀。 */
    private static String answerText(List<Map<String, Object>> questions, AskUserAnswerRequestDTO.AnswerItem item, boolean withQuestion) {
        Map<String, Object> question = questions.stream()
                .filter((candidate) -> item.questionId() == null || item.questionId().equals(candidate.get("id")))
                .findFirst().orElse(null);
        List<String> parts = new ArrayList<>();
        if (item.optionIds() != null) {
            for (String optionId : item.optionIds()) {
                parts.add(optionLabel(question, optionId));
            }
        }
        if (item.freeText() != null && !item.freeText().isBlank()) parts.add(item.freeText());
        String value = String.join("、", parts);
        return withQuestion && question != null ? question.get("question") + "：" + value : value;
    }

    private static String optionLabel(Map<String, Object> question, String optionId) {
        if (question != null && question.get("options") instanceof List<?> options) {
            return options.stream()
                    .filter((option) -> option instanceof Map<?, ?> map && optionId.equals(map.get("id")))
                    .map((option) -> String.valueOf(((Map<?, ?>) option).get("label")))
                    .findFirst().orElse(optionId);
        }
        return optionId;
    }

    /**
     * Turn a previously proposed generation intent into a real task, after the user confirmed it.
     *
     * <p>The intent is re-read from the session's own message history rather than trusted from
     * the request, so a client cannot confirm an intent the agent never proposed or one that
     * belongs to another user. The idempotency key is derived from the intent, so a double
     * click replays the existing task instead of queueing a second one.
     */
    @Transactional
    public Map<String, Object> confirmGenerationIntent(String sessionId, String previewId) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        Map<String, Object> intent = StudioAgentIntentSupport.find(
                messages.listBySession(session.getId(), session.getUserId()), previewId, payloads);
        if (intent == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "GENERATION_INTENT_NOT_FOUND",
                    "generation intent not found in this session", false);
        }
        GenerationTaskResponseDTO task = generationTaskService.createFromAgentIntent(
                session.getWorkspaceId(),
                StudioAgentIntentSupport.textOrNull(intent.get("modelId")),
                StudioAgentIntentSupport.textOrNull(intent.get("prompt")),
                StudioAgentIntentSupport.textOrNull(intent.get("aspectRatio")),
                session.getId() + ":" + previewId
        );
        // Freeze credits against the task — generation spends real money. The ref is the taskId
        // so the poller can settle (on success) or refund (on failure) using the same ref.
        int creditCost = modelCreditCost(StudioAgentIntentSupport.textOrNull(intent.get("modelId")));
        if (creditCost > 0) {
            try {
                creditService.freeze(session.getUserId(), creditCost, "gen_freeze", task.taskId());
            } catch (ApiProblem freezeFailed) {
                // The task exists but the user cannot afford it — cancel it so the poller skips it.
                generationTaskService.cancel(task.taskId());
                throw freezeFailed;
            }
        }
        Map<String, Object> result = new HashMap<>();
        result.put("previewId", previewId);
        result.put("ok", true);
        result.put("taskId", task.taskId());
        result.put("status", task.status());
        result.put("model", task.model());
        result.put("creditCost", creditCost);
        return result;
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

    private int modelCreditCost(String catalogModelId) {
        if (catalogModelId == null || catalogModelId.isBlank()) return 1;
        Map<String, Object> model = modelCatalog.findById(catalogModelId);
        if (model == null) return 1;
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
