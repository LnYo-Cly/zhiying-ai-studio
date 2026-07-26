package io.github.lnyocly.zhiying.studio.agent.app;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import io.github.lnyocly.zhiying.studio.agent.api.AgentMessageResponse;
import io.github.lnyocly.zhiying.studio.agent.api.AgentRunResponse;
import io.github.lnyocly.zhiying.studio.agent.api.AgentSessionResponse;
import io.github.lnyocly.zhiying.studio.agent.api.AskUserAnswerRequest;
import io.github.lnyocly.zhiying.studio.agent.api.ModelCatalogItemResponse;
import io.github.lnyocly.zhiying.studio.agent.api.OpenSessionRequest;
import io.github.lnyocly.zhiying.studio.agent.api.SendMessageRequest;
import io.github.lnyocly.zhiying.studio.agent.api.SendMessageResponse;
import io.github.lnyocly.zhiying.studio.agent.llm.AnthropicMessagesDialTone;
import io.github.lnyocly.zhiying.studio.agent.runtime.StudioReactAgentGateway;
import io.github.lnyocly.zhiying.studio.agent.runtime.AskUserNeededException;
import io.github.lnyocly.zhiying.studio.agent.runtime.AgentTurnContext;
import io.github.lnyocly.zhiying.generation.application.GenerationTaskService;
import io.github.lnyocly.zhiying.generation.api.GenerationTaskResponse;
import io.github.lnyocly.zhiying.studio.agent.runtime.HostAskUserToolExecutor;
import io.github.lnyocly.zhiying.studio.agent.runtime.HostStudioToolExecutor;
import io.github.lnyocly.zhiying.billing.application.CreditService;
import io.github.lnyocly.zhiying.billing.application.SubscriptionService;
import io.github.lnyocly.ai4j.agent.AgentResult;
import io.github.lnyocly.zhiying.studio.agent.llm.LlmChatResult;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentAskUserEntity;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentAskUserMapper;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentMessageEntity;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentMessageMapper;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentRunEntity;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentRunMapper;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentSessionEntity;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentSessionMapper;
import io.github.lnyocly.zhiying.studio.agent.persistence.ModelCatalogMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class StudioAgentService {

    /** `[{type=input_text, text=<payload>}]` — a Java List#toString of content blocks. */
    private static final Pattern JAVA_BLOCK_TEXT =
            Pattern.compile("^\\[?\\{.*?\\btext=(.*)\\}\\]?$", Pattern.DOTALL);

    private final CurrentUserService currentUserService;
    private final AgentSessionMapper sessionMapper;
    private final AgentMessageMapper messageMapper;
    private final AgentRunMapper runMapper;
    private final AgentAskUserMapper askUserMapper;
    private final ModelCatalogMapper modelCatalogMapper;
    private final AnthropicMessagesDialTone dialTone;
    private final StudioReactAgentGateway reactGateway;
    private final GenerationTaskService generationTaskService;
    private final CreditService creditService;
    private final SubscriptionService subscriptionService;
    private final ObjectMapper objectMapper;

    public StudioAgentService(
            CurrentUserService currentUserService,
            AgentSessionMapper sessionMapper,
            AgentMessageMapper messageMapper,
            AgentRunMapper runMapper,
            AgentAskUserMapper askUserMapper,
            ModelCatalogMapper modelCatalogMapper,
            AnthropicMessagesDialTone dialTone,
            StudioReactAgentGateway reactGateway,
            GenerationTaskService generationTaskService,
            CreditService creditService,
            SubscriptionService subscriptionService,
            ObjectMapper objectMapper
    ) {
        this.currentUserService = currentUserService;
        this.sessionMapper = sessionMapper;
        this.messageMapper = messageMapper;
        this.runMapper = runMapper;
        this.askUserMapper = askUserMapper;
        this.modelCatalogMapper = modelCatalogMapper;
        this.dialTone = dialTone;
        this.reactGateway = reactGateway;
        this.generationTaskService = generationTaskService;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
        this.objectMapper = objectMapper;
    }

    public List<ModelCatalogItemResponse> listModels(String modality) {
        return modelCatalogMapper.listEnabled(modality).stream().map(this::toModel).toList();
    }

    @Transactional
    public AgentSessionResponse openSession(OpenSessionRequest request) {
        String userId = currentUserService.userId();
        AgentSessionEntity existing = sessionMapper.findActive(userId, request.workspaceId());
        if (existing != null) {
            return toSession(existing);
        }

        String modelId = blankTo(request.modelId(), "minimax-m3");
        Map<String, Object> model = modelCatalogMapper.findById(modelId);
        if (model == null || !Boolean.TRUE.equals(asBool(model.get("enabled")))) {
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
        entity.setId(id("ses"));
        entity.setUserId(userId);
        entity.setWorkspaceId(request.workspaceId());
        entity.setProjectId(request.projectId());
        entity.setTitle(blankTo(request.title(), "创作会话"));
        entity.setStatus("active");
        entity.setProviderId(String.valueOf(model.get("providerId")));
        entity.setModelId(String.valueOf(model.get("id")));
        entity.setProtocol(String.valueOf(model.get("protocol")));
        entity.setAi4jSessionId("ai4j_" + entity.getId());
        entity.setMetadataJson("{}");
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        sessionMapper.insert(entity);
        return toSession(entity);
    }

    public List<AgentSessionResponse> listSessions(String workspaceId) {
        return sessionMapper.listByWorkspace(currentUserService.userId(), workspaceId).stream().map(this::toSession).toList();
    }

    public AgentSessionResponse getSession(String sessionId) {
        return toSession(requireOwnedSession(sessionId));
    }

    @Transactional
    public AgentSessionResponse archiveSession(String sessionId) {
        AgentSessionEntity entity = requireOwnedSession(sessionId);
        Instant now = Instant.now();
        sessionMapper.updateStatus(entity.getId(), entity.getUserId(), "archived", now);
        entity.setStatus("archived");
        entity.setUpdatedAt(now);
        return toSession(entity);
    }

    public List<AgentMessageResponse> listMessages(String sessionId) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        return messageMapper.listBySession(session.getId(), session.getUserId()).stream().map(this::toMessage).toList();
    }

    @Transactional
    public SendMessageResponse sendMessage(String sessionId, SendMessageRequest request) {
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
        run.setId(id("run"));
        run.setSessionId(session.getId());
        run.setUserId(session.getUserId());
        run.setStatus("running");
        run.setTriggerKind(request.clientRequestId() != null && request.clientRequestId().startsWith("ask_user_")
                ? "resume_ask_user" : "user_message");
        run.setRequestJson(writeJson(Map.of(
                "text", request.text(),
                "clientRequestId", request.clientRequestId() == null ? "" : request.clientRequestId()
        )));
        run.setResultJson("{}");
        run.setStartedAt(now);
        runMapper.insert(run);



        List<Map<String, String>> history = new ArrayList<>();
        for (AgentMessageEntity prior : messageMapper.listBySession(session.getId(), session.getUserId())) {
            if (prior.getId().equals(userEntity.getId())) continue;
            Map<String, Object> content = readJson(prior.getContentJson());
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
                sessionMapper.updateAi4jSessionId(session.getId(), session.getUserId(), ai4jSessionId, Instant.now());
            }
            AgentResult agentResult;
            try {
                AgentTurnContext.set(new AgentTurnContext(
                        session.getUserId(),
                        session.getWorkspaceId(),
                        session.getId(),
                        request.workspaceSnapshot()
                ));
                agentResult = reactGateway.chat(
                        ai4jSessionId,
                        session.getUserId(),
                        session.getWorkspaceId(),
                        session.getProviderId(),
                        session.getModelId(),
                        session.getProtocol(),
                        request.text()
                );
            } catch (AskUserNeededException askEx) {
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
                askMsg.put("tool", HostAskUserToolExecutor.TOOL_NAME);
                askMsg.put("callId", askEx.getCallId());
                askMsg.put("request", askReq);
                insertMessage(session, "ask_user", askMsg, null, null, Instant.now());

                run.setStatus("waiting_user");
                run.setResultJson(writeJson(Map.of(
                        "askUserId", ask.getId(),
                        "tool", HostAskUserToolExecutor.TOOL_NAME,
                        "callId", askEx.getCallId() == null ? "" : askEx.getCallId()
                )));
                run.setFinishedAt(null);
                runMapper.finish(run);
                touchSession(session.getId(), session.getUserId(), Instant.now());
                return new SendMessageResponse(
                        toMessage(userEntity),
                        toRun(runMapper.findById(run.getId())),
                        "/api/v1/studio/agent/runs/" + run.getId() + "/events"
                );
            }
            String text = normalizeAssistantText(agentResult.getOutputText());
            Map<String, Object> assistantContent = new HashMap<>();
            assistantContent.put("text", text);
            assistantContent.put("live", true);
            assistantContent.put("runtime", "react");
            assistantContent.put("providerId", session.getProviderId());
            assistantContent.put("modelId", session.getModelId());
            assistantContent.put("protocol", session.getProtocol());
            assistantContent.put("ai4jSessionId", ai4jSessionId);
            assistantContent.put("steps", agentResult.getSteps());
            AgentTurnContext turn = AgentTurnContext.get();
            if (turn != null) {
                List<Map<String, Object>> canvasBatches = new ArrayList<>();
                List<Map<String, Object>> generationBatches = new ArrayList<>();
                for (Map<String, Object> batch : turn.getProposedOpBatches()) {
                    if (HostStudioToolExecutor.GENERATION_INTENT_KIND.equals(batch.get("kind"))) {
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
            Integer inTok = agentResult.getInputTokens() == null ? null : Math.toIntExact(agentResult.getInputTokens());
            Integer outTok = agentResult.getOutputTokens() == null ? null : Math.toIntExact(agentResult.getOutputTokens());
            insertMessage(session, "assistant", assistantContent, inTok, outTok, Instant.now());

            run.setStatus("succeeded");
            // Deduct chat credits after a successful turn. The ledger ref makes this idempotent.
            if (chatCost > 0) {
                creditService.deduct(session.getUserId(), chatCost, "agent_turn", run.getId());
            }
            run.setResultJson(writeJson(Map.of(
                    "text", text,
                    "live", true,
                    "runtime", "react",
                    "ai4jSessionId", ai4jSessionId
            )));
            run.setFinishedAt(Instant.now());
            runMapper.finish(run);
        } catch (Exception ex) {
            // Fallback to single-shot dial-tone if react runtime fails.
            try {
                LlmChatResult llm = dialTone.chat(session.getModelId(), request.text(), history);
                Map<String, Object> assistantContent = new HashMap<>();
                assistantContent.put("text", llm.text());
                assistantContent.put("live", llm.live());
                assistantContent.put("runtime", "dialtone-fallback");
                assistantContent.put("providerId", llm.providerId());
                assistantContent.put("modelId", llm.modelId());
                assistantContent.put("protocol", llm.protocol());
                assistantContent.put("reactError", safeMessage(ex));
                insertMessage(session, "assistant", assistantContent, llm.inputTokens(), llm.outputTokens(), Instant.now());
                run.setStatus("succeeded");
                run.setResultJson(writeJson(Map.of("text", llm.text(), "live", true, "runtime", "dialtone-fallback")));
                run.setFinishedAt(Instant.now());
                runMapper.finish(run);
                touchSession(session.getId(), session.getUserId(), Instant.now());
                return new SendMessageResponse(
                        toMessage(userEntity),
                        toRun(runMapper.findById(run.getId())),
                        "/api/v1/studio/agent/runs/" + run.getId() + "/events"
                );
            } catch (Exception ignored) {
                // fall through to original failure path
            }
            Map<String, Object> errContent = Map.of(
                    "text", "模型调用失败：" + safeMessage(ex),
                    "live", false
            );
            insertMessage(session, "assistant", errContent, null, null, Instant.now());
            run.setStatus("failed");
            run.setErrorCode("LLM_ERROR");
            run.setErrorMessage(safeMessage(ex));
            run.setResultJson(writeJson(Map.of("error", safeMessage(ex))));
            run.setFinishedAt(Instant.now());
            runMapper.finish(run);
        } finally {
            // Tomcat reuses threads: a leaked turn context would expose this user's
            // workspace snapshot to whoever lands on the thread next.
            AgentTurnContext.clear();
        }

        touchSession(session.getId(), session.getUserId(), Instant.now());

        return new SendMessageResponse(
                toMessage(userEntity),
                toRun(runMapper.findById(run.getId())),
                "/api/v1/studio/agent/runs/" + run.getId() + "/events"
        );
    }

    public Map<String, Object> getRunEventBundle(String runId) {
        AgentRunEntity run = requireOwnedRun(runId);
        Map<String, Object> bundle = new HashMap<>();
        bundle.put("run", toRun(run));
        if ("waiting_user".equals(run.getStatus())) {
            AgentAskUserEntity ask = askUserMapper.findPendingByRunId(run.getId(), run.getUserId());
            if (ask != null) {
                bundle.put("askUser", toAskUser(ask));
            }
        }
        return bundle;
    }

    public List<Map<String, Object>> listPendingAskUser(String sessionId) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        return askUserMapper.listPendingBySession(session.getId(), session.getUserId()).stream()
                .map(this::toAskUser)
                .toList();
    }

    public AgentRunResponse getRun(String runId) {
        return toRun(requireOwnedRun(runId));
    }

    /**
     * Host-mediated ask-user answer (ai4j-plugin-ask-user). Creates a resume run with user answer in history.
     */
    @Transactional
    public SendMessageResponse answerAskUser(String askUserId, AskUserAnswerRequest request) {
        String userId = currentUserService.userId();
        AgentAskUserEntity ask = askUserMapper.findById(askUserId);
        if (ask == null || !userId.equals(ask.getUserId()) || !"pending".equals(ask.getStatus())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "ASK_USER_NOT_FOUND", "ask-user request not found", false);
        }
        AgentSessionEntity session = requireOwnedSession(ask.getSessionId());
        Instant now = Instant.now();

        Map<String, Object> answer = new HashMap<>();
        if (request.optionId() != null) answer.put("optionId", request.optionId());
        if (request.freeText() != null) answer.put("freeText", request.freeText());
        ask.setAnswerJson(writeJson(answer));
        ask.setStatus("answered");
        ask.setAnsweredAt(now);
        int updated = askUserMapper.answer(ask);
        if (updated != 1) {
            throw new ApiProblem(HttpStatus.CONFLICT, "ASK_USER_NOT_PENDING", "ask-user already answered", false);
        }

        String text = request.freeText() != null && !request.freeText().isBlank()
                ? request.freeText()
                : ("option:" + (request.optionId() == null ? "" : request.optionId()));
        return sendMessage(session.getId(), new SendMessageRequest(text, null, "ask_user_" + askUserId));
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
        GenerationTaskResponse task = generationTaskService.createFromAgentIntent(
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
        result.put("status", task.status().value());
        result.put("model", task.model());
        result.put("creditCost", creditCost);
        return result;
    }

    /** Scan this session's assistant messages for an intent the agent actually proposed. */
    private Map<String, Object> findProposedIntent(AgentSessionEntity session, String previewId) {
        List<AgentMessageEntity> messages = messageMapper.listBySession(session.getId(), session.getUserId());
        for (int i = messages.size() - 1; i >= 0; i--) {
            AgentMessageEntity message = messages.get(i);
            if (!"assistant".equals(message.getRole())) continue;
            Object raw = readJson(message.getContentJson()).get("generationIntents");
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
        entity.setId(id("ask"));
        entity.setRunId(runId);
        entity.setSessionId(session.getId());
        entity.setUserId(session.getUserId());
        entity.setRequestJson(writeJson(request));
        entity.setAnswerJson(null);
        entity.setStatus("pending");
        entity.setCreatedAt(createdAt);
        askUserMapper.insert(entity);
        return entity;
    }

    private AgentRunEntity requireOwnedRun(String runId) {
        AgentRunEntity run = runMapper.findById(runId);
        if (run == null || !currentUserService.userId().equals(run.getUserId())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "RUN_NOT_FOUND", "run not found", false);
        }
        return run;
    }

    private Map<String, Object> toAskUser(AgentAskUserEntity entity) {
        Map<String, Object> out = new HashMap<>();
        out.put("id", entity.getId());
        out.put("runId", entity.getRunId());
        out.put("sessionId", entity.getSessionId());
        out.put("status", entity.getStatus());
        out.put("request", readJson(entity.getRequestJson()));
        out.put("createdAt", entity.getCreatedAt() == null ? null : entity.getCreatedAt().toString());
        return out;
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
        entity.setId(id("msg"));
        entity.setSessionId(session.getId());
        entity.setUserId(session.getUserId());
        entity.setRole(role);
        entity.setContentJson(writeJson(content));
        entity.setTokenInput(tokenIn);
        entity.setTokenOutput(tokenOut);
        entity.setCreatedAt(createdAt);
        messageMapper.insert(entity);
        return entity;
    }

    private void touchSession(String sessionId, String userId, Instant now) {
        // reuse status update path for updated_at; keep status active
        sessionMapper.updateStatus(sessionId, userId, "active", now);
    }

    private AgentSessionEntity requireOwnedSession(String sessionId) {
        String userId = currentUserService.userId();
        AgentSessionEntity entity = sessionMapper.findById(sessionId);
        if (entity == null || !userId.equals(entity.getUserId())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "SESSION_NOT_FOUND", "session not found", false);
        }
        return entity;
    }

    private AgentSessionResponse toSession(AgentSessionEntity entity) {
        return new AgentSessionResponse(
                entity.getId(),
                entity.getWorkspaceId(),
                entity.getProjectId(),
                entity.getTitle(),
                entity.getStatus(),
                entity.getProviderId(),
                entity.getModelId(),
                entity.getProtocol(),
                entity.getCreatedAt(),
                entity.getUpdatedAt(),
                entity.getLastMessageAt()
        );
    }

    private AgentMessageResponse toMessage(AgentMessageEntity entity) {
        return new AgentMessageResponse(
                entity.getId(),
                entity.getSessionId(),
                entity.getRole(),
                readJson(entity.getContentJson()),
                entity.getCreatedAt()
        );
    }

    private AgentRunResponse toRun(AgentRunEntity entity) {
        return new AgentRunResponse(
                entity.getId(),
                entity.getSessionId(),
                entity.getStatus(),
                entity.getTriggerKind(),
                entity.getErrorCode(),
                entity.getErrorMessage(),
                entity.getStartedAt(),
                entity.getFinishedAt()
        );
    }

    private ModelCatalogItemResponse toModel(Map<String, Object> row) {
        Map<String, Object> metadata = Map.of();
        Object raw = row.get("metadataJson");
        if (raw instanceof String s && !s.isBlank()) {
            metadata = readJson(s);
        }
        Integer ctx = null;
        Object cwt = row.get("contextWindowTokens");
        if (cwt instanceof Number n) ctx = n.intValue();
        return new ModelCatalogItemResponse(
                String.valueOf(row.get("id")),
                String.valueOf(row.get("modality")),
                String.valueOf(row.get("providerId")),
                String.valueOf(row.get("protocol")),
                String.valueOf(row.get("displayName")),
                ctx,
                Boolean.TRUE.equals(asBool(row.get("supportsVision"))),
                Boolean.TRUE.equals(asBool(row.get("supportsTools"))),
                Boolean.TRUE.equals(asBool(row.get("enabled"))),
                metadata
        );
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw new ApiProblem(HttpStatus.INTERNAL_SERVER_ERROR, "JSON_WRITE_FAILED", "json write failed", true);
        }
    }

    private Map<String, Object> readJson(String raw) {
        if (raw == null || raw.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(raw, new TypeReference<>() {
            });
        } catch (Exception ex) {
            return Map.of("raw", raw);
        }
    }

    private static String id(String prefix) {
        return prefix + "_" + UUID.randomUUID().toString().replace("-", "");
    }

    private static String blankTo(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }

    /**
     * Anthropic-compatible providers do not agree on how a final message comes back. Some hand
     * the content blocks over as JSON, some as a Java {@code List#toString()}, and Minimax nests
     * one inside the other. Unwrap until plain text is left so the chat panel never shows
     * {@code [{type=input_text, text=...}]}.
     */
    String normalizeAssistantText(String raw) {
        String text = raw == null ? "" : raw.trim();
        for (int depth = 0; depth < 4; depth++) {
            String unwrapped = unwrapContentBlocks(text);
            if (unwrapped.equals(text)) break;
            text = unwrapped;
        }
        return text;
    }

    private String unwrapContentBlocks(String text) {
        if (text.isEmpty() || (text.charAt(0) != '[' && text.charAt(0) != '{')) {
            return text;
        }
        try {
            String joined = joinBlockText(objectMapper.readTree(text));
            if (joined != null && !joined.isBlank()) return joined.trim();
        } catch (Exception ignored) {
            // not JSON; fall through to the Java toString shape
        }
        Matcher matcher = JAVA_BLOCK_TEXT.matcher(text);
        return matcher.matches() ? matcher.group(1).trim() : text;
    }

    /** Collect the `text` of every content block; null when this is not a block envelope. */
    private static String joinBlockText(com.fasterxml.jackson.databind.JsonNode node) {
        if (node.isObject()) {
            return node.path("text").isTextual() ? node.get("text").asText() : null;
        }
        if (!node.isArray()) return null;
        StringBuilder out = new StringBuilder();
        for (com.fasterxml.jackson.databind.JsonNode element : node) {
            String part = joinBlockText(element);
            if (part == null) return null;
            out.append(part);
        }
        return out.toString();
    }

    /** Per-invocation credit cost from the catalog; defaults to 1 if unset. */
    private int modelCreditCost(String catalogModelId) {
        if (catalogModelId == null || catalogModelId.isBlank()) return 1;
        Map<String, Object> model = modelCatalogMapper.findById(catalogModelId);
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

    private static Boolean asBool(Object value) {
        if (value instanceof Boolean b) return b;
        if (value == null) return false;
        return Boolean.parseBoolean(String.valueOf(value));
    }

    private static String safeMessage(Exception ex) {
        String msg = ex.getMessage();
        if (msg == null || msg.isBlank()) return ex.getClass().getSimpleName();
        return msg.length() > 300 ? msg.substring(0, 300) : msg;
    }
}
