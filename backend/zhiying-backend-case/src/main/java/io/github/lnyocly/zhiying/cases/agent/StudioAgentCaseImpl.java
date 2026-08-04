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
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class StudioAgentCaseImpl implements IStudioAgentCase {
    private static final String ASK_USER_TOOL = "ask_user";
    private static final String GENERATION_INTENT_KIND = "generation_intent";


    private final CurrentUserPort currentUser;
    private final AgentSessionRepository sessions;
    private final AgentMessageRepository messages;
    private final AgentRunRepository runs;
    private final AgentAskUserRepository asks;
    private final ModelCatalogRepository modelCatalog;
    private final AgentDialTonePort dialTone;
    private final AgentRuntimePort reactGateway;
    private final GenerationTaskCaseImpl generationTaskService;
    private final CreditCaseImpl creditService;
    private final SubscriptionCaseImpl subscriptionService;
    private final StudioAgentPayloadMapper payloads;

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
        this.currentUser = currentUser;
        this.sessions = sessions;
        this.messages = messages;
        this.runs = runs;
        this.asks = asks;
        this.modelCatalog = modelCatalog;
        this.dialTone = dialTone;
        this.reactGateway = reactGateway;
        this.generationTaskService = generationTaskService;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
        this.payloads = new StudioAgentPayloadMapper(objectMapper);
    }

    public List<ModelCatalogItemResponseDTO> listModels(String modality) {
        return modelCatalog.listEnabled(modality).stream().map(payloads::toModel).toList();
    }

    @Transactional
    public AgentSessionResponseDTO openSession(OpenSessionRequestDTO request) {
        String userId = currentUser.userId();
        AgentSessionEntity existing = sessions.findActive(userId, request.workspaceId());
        if (existing != null) {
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
        entity.setMetadataJson("{}");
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

    public List<AgentMessageResponseDTO> listMessages(String sessionId) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        return messages.listBySession(session.getId(), session.getUserId()).stream().map(payloads::toMessage).toList();
    }

    @Transactional
    public SendMessageResponseDTO sendMessage(String sessionId, SendMessageRequestDTO request) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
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

        AgentRunEntity run = new AgentRunEntity();
        run.setId(payloads.id("run"));
        run.setSessionId(session.getId());
        run.setUserId(session.getUserId());
        run.setStatus("running");
        run.setTriggerKind(request.clientRequestId() != null && request.clientRequestId().startsWith("ask_user_")
                ? "resume_ask_user" : "user_message");
        run.setRequestJson(payloads.writeJson(Map.of(
                "text", request.text(),
                "clientRequestId", request.clientRequestId() == null ? "" : request.clientRequestId()
        )));
        run.setResultJson("{}");
        run.setStartedAt(now);
        runs.insert(run);



        List<Map<String, String>> history = new ArrayList<>();
        for (AgentMessageEntity prior : messages.listBySession(session.getId(), session.getUserId())) {
            if (prior.getId().equals(userEntity.getId())) continue;
            Map<String, Object> content = payloads.readJson(prior.getContentJson());
            Object text = content.get("text");
            if (text == null) continue;
            if ("ask_user".equals(prior.getRole()) || "tool".equals(prior.getRole()) || "system".equals(prior.getRole())) {
                continue;
            }
            String role = "assistant".equals(prior.getRole()) ? "assistant" : "user";
            history.add(Map.of("role", role, "content", String.valueOf(text)));
        }

        try {
            String ai4jSessionId = session.getAi4jSessionId();
            if (ai4jSessionId == null || ai4jSessionId.isBlank()) {
                ai4jSessionId = "ai4j_" + session.getId();
                session.setAi4jSessionId(ai4jSessionId);
                sessions.updateAi4jSessionId(session.getId(), session.getUserId(), ai4jSessionId, Instant.now());
            }
            AgentRuntimePort.AgentResult agentResult;
            try {
                AgentTurnContext.set(new AgentTurnContext(
                        session.getUserId(),
                        session.getWorkspaceId(),
                        session.getId(),
                        request.workspaceSnapshot()
                ));
                agentResult = reactGateway.chat(new AgentRuntimePort.ChatRequest(
                        ai4jSessionId,
                        session.getUserId(),
                        session.getWorkspaceId(),
                        session.getId(),
                        session.getProviderId(),
                        session.getModelId(),
                        session.getProtocol(),
                        request.text(),
                        request.workspaceSnapshot()
                ));
            } catch (AgentRuntimePort.AgentUserInputRequiredException askEx) {
                Map<String, Object> askReq = new HashMap<>(askEx.getRequestEnvelope());
                // Normalize choices -> options[{id,label}] for FE protocol
                List<Map<String, String>> options = new ArrayList<>();
                if (askEx.getChoices() != null) {
                    int i = 0;
                    for (String choice : askEx.getChoices()) {
                        String id = "opt_" + (i++);
                        options.add(Map.of("id", id, "label", choice));
                    }
                }
                askReq.put("options", options);
                askReq.put("allowFreeText", true);
                if (!options.isEmpty() && askEx.getDefaultChoice() != null) {
                    askReq.put("defaultChoice", askEx.getDefaultChoice());
                }
                AgentAskUserEntity ask = createPendingAskForRun(session, run.getId(), askReq, Instant.now());
                Map<String, Object> askMsg = new HashMap<>();
                askMsg.put("text", askEx.getQuestion());
                askMsg.put("askUserId", ask.getId());
                askMsg.put("tool", ASK_USER_TOOL);
                askMsg.put("callId", askEx.getCallId());
                askMsg.put("request", askReq);
                insertMessage(session, "ask_user", askMsg, null, null, Instant.now());

                run.setStatus("waiting_user");
                run.setResultJson(payloads.writeJson(Map.of(
                        "askUserId", ask.getId(),
                        "tool", ASK_USER_TOOL,
                        "callId", askEx.getCallId() == null ? "" : askEx.getCallId()
                )));
                run.setFinishedAt(null);
                runs.finish(run);
                touchSession(session.getId(), session.getUserId(), Instant.now());
                return new SendMessageResponseDTO(
                        payloads.toMessage(userEntity),
                        payloads.toRun(runs.findById(run.getId())),
                        "/api/v1/studio/agent/runs/" + run.getId() + "/events"
                );
            }
            String text = normalizeAssistantText(agentResult.outputText());
            Map<String, Object> assistantContent = new HashMap<>();
            assistantContent.put("text", text);
            assistantContent.put("live", true);
            assistantContent.put("runtime", "react");
            assistantContent.put("providerId", session.getProviderId());
            assistantContent.put("modelId", session.getModelId());
            assistantContent.put("protocol", session.getProtocol());
            assistantContent.put("ai4jSessionId", ai4jSessionId);
            assistantContent.put("steps", agentResult.steps());
            AgentTurnContext turn = AgentTurnContext.get();
            if (turn != null) {
                List<Map<String, Object>> canvasBatches = new ArrayList<>();
                List<Map<String, Object>> generationBatches = new ArrayList<>();
                for (Map<String, Object> batch : turn.getProposedOpBatches()) {
                    if (GENERATION_INTENT_KIND.equals(batch.get("kind"))) {
                        generationBatches.add(batch);
                    } else {
                        canvasBatches.add(batch);
                    }
                }
                if (!canvasBatches.isEmpty()) {
                    assistantContent.put("workspaceOpsPreviews", canvasBatches);
                }
                List<Map<String, Object>> generationIntents = collectGenerationIntents(generationBatches);
                if (!generationIntents.isEmpty()) {
                    assistantContent.put("generationIntents", generationIntents);
                }
            }
            Integer inTok = agentResult.inputTokens() == null ? null : Math.toIntExact(agentResult.inputTokens());
            Integer outTok = agentResult.outputTokens() == null ? null : Math.toIntExact(agentResult.outputTokens());
            insertMessage(session, "assistant", assistantContent, inTok, outTok, Instant.now());

            run.setStatus("succeeded");
            // Deduct chat credits after a successful turn. The ledger ref makes this idempotent.
            if (chatCost > 0) {
                creditService.deduct(session.getUserId(), chatCost, "agent_turn", run.getId());
            }
            run.setResultJson(payloads.writeJson(Map.of(
                    "text", text,
                    "live", true,
                    "runtime", "react",
                    "ai4jSessionId", ai4jSessionId
            )));
            run.setFinishedAt(Instant.now());
            runs.finish(run);
        } catch (Exception ex) {
            // Fallback to single-shot dial-tone if react runtime fails.
            try {
                AgentDialTonePort.ChatResult llm = dialTone.chat(session.getModelId(), request.text(), history);
                Map<String, Object> assistantContent = new HashMap<>();
                assistantContent.put("text", llm.text());
                assistantContent.put("live", llm.live());
                assistantContent.put("runtime", "dialtone-fallback");
                assistantContent.put("providerId", llm.providerId());
                assistantContent.put("modelId", llm.modelId());
                assistantContent.put("protocol", llm.protocol());
                assistantContent.put("reactError", payloads.safeMessage(ex));
                insertMessage(session, "assistant", assistantContent, llm.inputTokens(), llm.outputTokens(), Instant.now());
                run.setStatus("succeeded");
                run.setResultJson(payloads.writeJson(Map.of("text", llm.text(), "live", true, "runtime", "dialtone-fallback")));
                run.setFinishedAt(Instant.now());
                runs.finish(run);
                touchSession(session.getId(), session.getUserId(), Instant.now());
                return new SendMessageResponseDTO(
                        payloads.toMessage(userEntity),
                        payloads.toRun(runs.findById(run.getId())),
                        "/api/v1/studio/agent/runs/" + run.getId() + "/events"
                );
            } catch (Exception ignored) {
                // fall through to original failure path
            }
            Map<String, Object> errContent = Map.of(
                    "text", "模型调用失败：" + payloads.safeMessage(ex),
                    "live", false
            );
            insertMessage(session, "assistant", errContent, null, null, Instant.now());
            run.setStatus("failed");
            run.setErrorCode("LLM_ERROR");
            run.setErrorMessage(payloads.safeMessage(ex));
            run.setResultJson(payloads.writeJson(Map.of("error", payloads.safeMessage(ex))));
            run.setFinishedAt(Instant.now());
            runs.finish(run);
        } finally {
            // Tomcat reuses threads: a leaked turn context would expose this user's
            // workspace snapshot to whoever lands on the thread next.
            AgentTurnContext.clear();
        }

        touchSession(session.getId(), session.getUserId(), Instant.now());

        return new SendMessageResponseDTO(
                payloads.toMessage(userEntity),
                payloads.toRun(runs.findById(run.getId())),
                "/api/v1/studio/agent/runs/" + run.getId() + "/events"
        );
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
        if (request.optionId() != null) answer.put("optionId", request.optionId());
        if (request.freeText() != null) answer.put("freeText", request.freeText());
        ask.setAnswerJson(payloads.writeJson(answer));
        ask.setStatus("answered");
        ask.setAnsweredAt(now);
        int updated = asks.answer(ask);
        if (updated != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ASK_USER_NOT_PENDING", "ask-user already answered", false);
        }

        String text = request.freeText() != null && !request.freeText().isBlank()
                ? request.freeText()
                : ("option:" + (request.optionId() == null ? "" : request.optionId()));
        return sendMessage(session.getId(), new SendMessageRequestDTO(text, null, "ask_user_" + askUserId));
    }

    /**
     * request_generation only records intent inside the ReAct loop. The host does NOT create
     * the task here: generation spends real money, so it follows the same propose/apply rule
     * as canvas ops and waits for an explicit confirm call.
     */
    private List<Map<String, Object>> collectGenerationIntents(List<Map<String, Object>> batches) {
        List<Map<String, Object>> intents = new ArrayList<>();
        for (Map<String, Object> batch : batches) {
            if (!(batch.get("payload") instanceof Map<?, ?> payload)) {
                continue;
            }
            Map<String, Object> intent = new HashMap<>();
            intent.put("previewId", String.valueOf(batch.get("previewId")));
            intent.put("status", "needs_confirm");
            intent.put("modality", textOrNull(payload.get("modality")));
            intent.put("modelId", textOrNull(payload.get("modelId")));
            intent.put("prompt", textOrNull(payload.get("prompt")));
            intent.put("aspectRatio", textOrNull(payload.get("aspectRatio")));
            intents.add(intent);
        }
        return intents;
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
        Map<String, Object> intent = findProposedIntent(session, previewId);
        if (intent == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "GENERATION_INTENT_NOT_FOUND",
                    "generation intent not found in this session", false);
        }
        GenerationTaskResponseDTO task = generationTaskService.createFromAgentIntent(
                session.getWorkspaceId(),
                textOrNull(intent.get("modelId")),
                textOrNull(intent.get("prompt")),
                textOrNull(intent.get("aspectRatio")),
                session.getId() + ":" + previewId
        );
        // Freeze credits against the task — generation spends real money. The ref is the taskId
        // so the poller can settle (on success) or refund (on failure) using the same ref.
        int creditCost = modelCreditCost(textOrNull(intent.get("modelId")));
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

    /** Scan this session's assistant messages for an intent the agent actually proposed. */
    private Map<String, Object> findProposedIntent(AgentSessionEntity session, String previewId) {
        List<AgentMessageEntity> history = this.messages.listBySession(session.getId(), session.getUserId());
        for (int i = history.size() - 1; i >= 0; i--) {
            AgentMessageEntity message = history.get(i);
            if (!"assistant".equals(message.getRole())) continue;
            Object raw = payloads.readJson(message.getContentJson()).get("generationIntents");
            if (!(raw instanceof List<?> intents)) continue;
            for (Object element : intents) {
                if (element instanceof Map<?, ?> intent && previewId.equals(String.valueOf(intent.get("previewId")))) {
                    Map<String, Object> copy = new HashMap<>();
                    intent.forEach((key, value) -> copy.put(String.valueOf(key), value));
                    return copy;
                }
            }
        }
        return null;
    }

    private AgentAskUserEntity createPendingAskForRun(
            AgentSessionEntity session,
            String runId,
            Map<String, Object> request,
            Instant createdAt
    ) {
        AgentAskUserEntity entity = new AgentAskUserEntity();
        entity.setId(payloads.id("ask"));
        entity.setRunId(runId);
        entity.setSessionId(session.getId());
        entity.setUserId(session.getUserId());
        entity.setRequestJson(payloads.writeJson(request));
        entity.setAnswerJson(null);
        entity.setStatus("pending");
        entity.setCreatedAt(createdAt);
        asks.insert(entity);
        return entity;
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

    private void touchSession(String sessionId, String userId, Instant now) {
        // reuse status update path for updated_at; keep status active
        sessions.updateStatus(sessionId, userId, "active", now);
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

    /** Tool payloads are loosely typed JSON; keep absent fields absent instead of the "null" literal. */
    private static String textOrNull(Object value) {
        if (value == null) return null;
        String text = String.valueOf(value);
        return text.isBlank() || "null".equals(text) ? null : text;
    }

}
