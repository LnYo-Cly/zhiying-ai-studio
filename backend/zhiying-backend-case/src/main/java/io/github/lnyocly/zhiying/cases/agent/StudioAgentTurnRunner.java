package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentProjectMemoryExtractionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentAskUserRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Instant;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Executes one agent turn on a worker thread (contract §10.3): streams events to the run
 * channel, folds them into message parts, and drives the run status machine. The HTTP
 * request has already returned by the time this runs.
 */
class StudioAgentTurnRunner {

    private static final Logger log = LoggerFactory.getLogger(StudioAgentTurnRunner.class);
    private static final String ASK_USER_TOOL = "ask_user";

    private final AgentSessionRepository sessions;
    private final AgentRunRepository runs;
    private final AgentAskUserRepository asks;
    private final AgentDialTonePort dialTone;
    private final AgentRuntimePort reactGateway;
    private final CreditCaseImpl creditService;
    private final StudioAgentPayloadMapper payloads;
    private final AgentRunEventBus bus;
    private final AgentAttachmentContext attachments;
    private final AgentProjectMemoryExtractionPort projectMemory;
    private final StudioAgentTurnMessages turnMessages;

    StudioAgentTurnRunner(AgentSessionRepository sessions, AgentMessageRepository messages,
                          AgentRunRepository runs, AgentAskUserRepository asks,
                          AgentDialTonePort dialTone, AgentRuntimePort reactGateway,
                          CreditCaseImpl creditService, StudioAgentPayloadMapper payloads,
                          AgentRunEventBus bus, AgentAttachmentContext attachments,
                          AgentProjectMemoryExtractionPort projectMemory) {
        this.sessions = sessions;
        this.runs = runs;
        this.asks = asks;
        this.dialTone = dialTone;
        this.reactGateway = reactGateway;
        this.creditService = creditService;
        this.payloads = payloads;
        this.bus = bus;
        this.attachments = attachments;
        this.projectMemory = projectMemory;
        this.turnMessages = new StudioAgentTurnMessages(messages, payloads);
    }

    void run(AgentSessionEntity session, AgentRunEntity run, SendMessageRequestDTO request,
             int chatCost, List<String> runtimeSkillNames) {
        runInternal(session, run, request, null, chatCost, runtimeSkillNames);
    }

    /**
     * Approval-resume turn (H3): no new user text. The grant carries the durable
     * decision; the gateway delivers it into the OPEN APPROVAL wait and the same
     * harness execution resumes, retrying the approved tool call.
     */
    void runApproval(AgentSessionEntity session, AgentRunEntity run,
                     AgentTurnContext.ApprovalGrant grant, Map<String, Object> workspaceSnapshot,
                     int chatCost, List<String> runtimeSkillNames) {
        runInternal(session, run, null,
                new ResumeTurn(grant, grant.delivery(), workspaceSnapshot,
                        StudioAgentTurnMessages.approvalFallbackText(grant)),
                chatCost, runtimeSkillNames);
    }

    /**
     * Async-wake turn (H4): the generation worker delivered the terminal task
     * result into the OPEN ASYNC_OPERATION wait; delivering via chat() resumes the
     * same harness execution with the patched tool output.
     */
    void runAsyncResume(AgentSessionEntity session, AgentRunEntity run,
                        Map<String, Object> waitDelivery,
                        int chatCost, List<String> runtimeSkillNames) {
        Object opId = waitDelivery.get("taskId") != null ? waitDelivery.get("taskId") : waitDelivery.get("batchId");
        String target = opId == null ? "" : "「" + opId + "」";
        runInternal(session, run, null,
                new ResumeTurn(null, waitDelivery, null,
                        "生成任务" + target + "已结束，请基于结果继续。"),
                chatCost, runtimeSkillNames);
    }

    /**
     * Zombie-resume turn (H4 sweeper): the wait was already DELIVERED but the
     * execution stayed READY (crash between delivery and resume) — re-drive it
     * directly; no delivery is pending.
     */
    void runExecutionResume(AgentSessionEntity session, AgentRunEntity run,
                            int chatCost, List<String> runtimeSkillNames) {
        runInternal(session, run, null,
                new ResumeTurn(null, null, null, "上一段执行已恢复，请继续。"),
                chatCost, runtimeSkillNames);
    }

    /**
     * The resume-turn payload: durable wait delivery (approval decision or async
     * result) plus the canvas snapshot/fallback text for the resumed slice. A null
     * waitDelivery with null grant drives {@code resumeExecution} (zombie resume).
     */
    record ResumeTurn(AgentTurnContext.ApprovalGrant grant,
                      Map<String, Object> waitDelivery,
                      Map<String, Object> workspaceSnapshot,
                      String fallbackText) {
    }

    private void runInternal(AgentSessionEntity session, AgentRunEntity run,
                             SendMessageRequestDTO request, ResumeTurn resume,
                             int chatCost, List<String> runtimeSkillNames) {
        String runId = run.getId();
        try {
            bus.publish(runId, "run.started", Map.of());
            doRun(session, run, request, resume, chatCost, runtimeSkillNames);
        } catch (Exception fatal) {
            // Neither the react runtime nor the dial-tone fallback produced a terminal state.
            log.error("agent turn crashed for run {}", runId, fatal);
            failRun(run, "AGENT_LOOP_ERROR", payloads.safeMessage(fatal));
        } finally {
            AgentTurnContext.clear();
            touchSession(session);
        }
    }

    private void doRun(AgentSessionEntity session, AgentRunEntity run, SendMessageRequestDTO request,
                       ResumeTurn resume, int chatCost, List<String> runtimeSkillNames) {
        String ai4jSessionId = ensureAi4jSessionId(session);
        AgentPartsCollector collector = new AgentPartsCollector();
        List<Map<String, String>> history = turnMessages.fallbackHistory(session);
        Map<String, Object> turnSnapshot = resume != null
                ? resume.workspaceSnapshot() : request.workspaceSnapshot();

        try {
            AgentTurnContext.set(new AgentTurnContext(
                    session.getUserId(), session.getProjectId(), session.getWorkspaceId(), session.getId(),
                    turnSnapshot, resume == null ? null : resume.grant(),
                    StudioAgentPermission.read(payloads, session),
                    turnSnapshot != null && Boolean.TRUE.equals(turnSnapshot.get("opening"))));
            // 快照段状态（lambda 持有，数组作可变容器）。
            StringBuilder[] textSegment = { new StringBuilder() };
            int[] segmentIndex = { 0 };
            AgentAttachmentContext.Prepared prepared = resume == null
                    ? attachments.prepare(request, session.getUserId(), session.getModelId()) : null;
            AgentRuntimePort.ChatRequest chatRequest = new AgentRuntimePort.ChatRequest(
                    ai4jSessionId,
                    session.getUserId(),
                    session.getWorkspaceId(),
                    session.getId(),
                    run.getId(),
                    session.getProviderId(),
                    session.getModelId(),
                    session.getProtocol(),
                    prepared == null ? null : prepared.promptText(),
                    prepared == null ? null : prepared.imageDataUris(),
                    turnSnapshot,
                    runtimeSkillNames,
                    resume == null ? null : resume.waitDelivery());
            // waitDelivery==null on a resume turn means the wait was already
            // delivered; re-drive the READY execution instead of a fresh run.
            boolean zombieResume = resume != null && resume.grant() == null
                    && resume.waitDelivery() == null;
            java.util.function.Consumer<AgentRuntimePort.AgentStreamEvent> listener =
                    event -> forwardEvent(session, run, collector, textSegment, segmentIndex, event);
            AgentRuntimePort.AgentResult agentResult = (zombieResume
                    ? reactGateway.resumeExecution(chatRequest, listener)
                    : reactGateway.chat(chatRequest, listener));
            if (isCancelled(run.getId())) return;
            String text = payloads.normalizeAssistantText(agentResult.outputText());
            AgentTurnOutcome outcome = AgentTurnOutcome.of(agentResult.stopReason());
            Map<String, Object> assistantContent = turnMessages.assistantContent(
                    session, run, ai4jSessionId, agentResult, text, outcome);
            List<Map<String, Object>> parts = collector.parts();

            if (outcome.truncated()) {
                finishTruncated(session, run, assistantContent, parts, agentResult, text, outcome);
                return;
            }
            // 先 CAS 抢占 succeeded 终态，再落消息与扣费：避免并发 cancel 时扣费不退且残留幽灵回复。
            run.setStatus("succeeded");
            run.setResultJson(payloads.writeJson(Map.of(
                    "text", text, "live", true, "runtime", "react", "ai4jSessionId", ai4jSessionId)));
            run.setFinishedAt(Instant.now());
            if (runs.finish(run) == 0) return;

            AgentMessageEntity assistant = insertAssistantMessage(session, assistantContent, parts, agentResult);
            int charged = 0;
            if (chatCost > 0 && creditService.deduct(session.getUserId(), chatCost, "agent_turn", run.getId())) {
                charged = chatCost;
            }
            AgentMemoryWriteback.dispatch(projectMemory, session, run, request, text, parts);
            bus.publish(run.getId(), "sources.message", Map.of("sources", List.of()));
            bus.publish(run.getId(), "assistant.message",
                    StudioAgentTurnMessages.assistantMessageEvent(assistant, text, charged));
            bus.publish(run.getId(), "run.succeeded", Map.of());
        } catch (AgentRuntimePort.AgentAsyncOperationException asyncEx) {
            handleAsyncWait(session, run, asyncEx);
        } catch (AgentRuntimePort.AgentApprovalRequiredException approvalEx) {
            handleApprovalWait(session, run, approvalEx);
        } catch (AgentRuntimePort.AgentUserInputRequiredException askEx) {
            handleAskUser(session, run, askEx);
        } catch (Exception ex) {
            log.error("agent turn failed runId={} session={}", run.getId(), session.getId(), ex);
            String fallbackText = resume == null
                    ? request.text() : resume.fallbackText();
            dialToneFallback(session, run, fallbackText, history, ex);
        }
    }

    private AgentMessageEntity insertAssistantMessage(AgentSessionEntity session,
                                                      Map<String, Object> assistantContent,
                                                      List<Map<String, Object>> parts,
                                                      AgentRuntimePort.AgentResult agentResult) {
        return turnMessages.insert(session, "assistant", assistantContent,
                parts.isEmpty() ? null : payloads.writeJson(parts),
                toInt(agentResult.inputTokens()),
                toInt(agentResult.outputTokens()),
                toInt(agentResult.cacheReadInputTokens()),
                toInt(agentResult.cacheCreationInputTokens()),
                toInt(agentResult.reasoningTokens()),
                Instant.now());
    }

    /**
     * 截断终态（E4）：走失败路径——不扣费、run 记 failed 并带截断码；已产出的正文先作为
     * assistant.message 下发，前端因此保留半截回复再显示提示，而不是丢掉整段。
     */
    private void finishTruncated(AgentSessionEntity session, AgentRunEntity run,
                                 Map<String, Object> assistantContent, List<Map<String, Object>> parts,
                                 AgentRuntimePort.AgentResult agentResult, String text,
                                 AgentTurnOutcome outcome) {
        String stopReason = agentResult.stopReason();
        run.setStatus("failed");
        run.setErrorCode(outcome.errorCode());
        run.setErrorMessage(outcome.message());
        run.setResultJson(payloads.writeJson(Map.of(
                "text", text, "truncated", true, "stopReason", stopReason == null ? "" : stopReason)));
        run.setFinishedAt(Instant.now());
        if (runs.finish(run) == 0) return;

        AgentMessageEntity assistant = insertAssistantMessage(session, assistantContent, parts, agentResult);
        bus.publish(run.getId(), "assistant.message",
                StudioAgentTurnMessages.assistantMessageEvent(assistant, text, 0));
        bus.publish(run.getId(), "run.failed", Map.of("code", outcome.errorCode(), "message", outcome.message()));
    }

    /**
     * 事件→SSE/收折管道（契约 §12.1/§12.2）：tool/task/memory（Y3-PR2 压缩分隔条）事件切段；
     * 快照按 partId 下发，FE 与 collector 以替换语义归并（不再逐事件净化——跨事件信封逐片段处理必然失效）。
     */
    private void forwardEvent(AgentSessionEntity session, AgentRunEntity run,
                              AgentPartsCollector collector, StringBuilder[] textSegment,
                              int[] segmentIndex, AgentRuntimePort.AgentStreamEvent event) {
        String type = event.type();
        if (type.startsWith("tool.") || type.startsWith("task.") || type.startsWith("memory.")) {
            if (textSegment[0].length() > 0) {
                textSegment[0] = new StringBuilder();
                segmentIndex[0]++;
            }
        } else if ("assistant.delta".equals(type) && event.payload().get("text") instanceof String raw) {
            textSegment[0].append(raw);
            String snapshot = payloads.normalizeAssistantText(textSegment[0].toString());
            if (!snapshot.isBlank()) {
                AgentRuntimePort.AgentStreamEvent snapshotEvent = new AgentRuntimePort.AgentStreamEvent(
                        "assistant.delta", Map.of("text", snapshot, "partId", "text_" + segmentIndex[0]));
                bus.publish(run.getId(), snapshotEvent.type(), snapshotEvent.payload());
                collector.accept(snapshotEvent);
            }
            return;
        }
        bus.publish(run.getId(), type, event.payload());
        collector.accept(event);
    }

    /**
     * The agent suspended on a durable Wait(ASYNC_OPERATION): park the run as
     * waiting_async and surface the in-flight generation task. The generation
     * worker owns the wake; the same harness execution resumes on delivery.
     */
    private void handleAsyncWait(AgentSessionEntity session, AgentRunEntity run,
                                 AgentRuntimePort.AgentAsyncOperationException asyncEx) {
        if (StudioAgentBatchWait.park(bus, payloads, runs, run, asyncEx)) { return; }
        run.setStatus("waiting_async");
        run.setResultJson(payloads.writeJson(Map.of(
                "waitId", asyncEx.getWaitId() == null ? "" : asyncEx.getWaitId(),
                "operationId", asyncEx.getOperationId() == null ? "" : asyncEx.getOperationId(),
                "taskId", asyncEx.getOperationId() == null ? "" : asyncEx.getOperationId())));
        run.setFinishedAt(null);
        if (runs.finish(run) == 0) return;

        bus.publish(run.getId(), "generation.submitted", Map.of(
                "waitId", asyncEx.getWaitId() == null ? "" : asyncEx.getWaitId(),
                "taskId", asyncEx.getOperationId() == null ? "" : asyncEx.getOperationId()));
        bus.publish(run.getId(), "run.waiting_async", Map.of(
                "waitId", asyncEx.getWaitId() == null ? "" : asyncEx.getWaitId(),
                "operationId", asyncEx.getOperationId() == null ? "" : asyncEx.getOperationId()));
    }

    /**
     * The agent suspended on a durable Wait(APPROVAL): park the run as
     * waiting_approval and surface the approval card. The run resolves only when
     * the host delivers the decision — the same harness execution then resumes.
     */
    private void handleApprovalWait(AgentSessionEntity session, AgentRunEntity run,
                                    AgentRuntimePort.AgentApprovalRequiredException approvalEx) {
        Map<String, Object> arguments = payloads.readJson(approvalEx.getArgumentsJson());
        Map<String, Object> card = new LinkedHashMap<>();
        card.put("waitId", approvalEx.getWaitId());
        card.put("toolName", approvalEx.getToolName());
        card.put("callId", approvalEx.getCallId());
        card.put("arguments", arguments);

        run.setStatus("waiting_approval");
        run.setResultJson(payloads.writeJson(Map.of(
                "waitId", approvalEx.getWaitId() == null ? "" : approvalEx.getWaitId(),
                "toolName", approvalEx.getToolName() == null ? "" : approvalEx.getToolName(),
                "callId", approvalEx.getCallId() == null ? "" : approvalEx.getCallId())));
        run.setFinishedAt(null);
        if (runs.finish(run) == 0) return;

        bus.publish(run.getId(), "approval.requested", Map.of("approval", card));
        bus.publish(run.getId(), "run.waiting_approval", Map.of(
                "waitId", approvalEx.getWaitId() == null ? "" : approvalEx.getWaitId()));
    }

    private void handleAskUser(AgentSessionEntity session, AgentRunEntity run,
                               AgentRuntimePort.AgentUserInputRequiredException askEx) {
        Map<String, Object> askReq = new HashMap<>(askEx.getRequestEnvelope());
        List<Map<String, Object>> questions = AgentAskUserQuestions.normalize(askReq);
        askReq.put("questions", questions);
        // 顶层单题快照只活在运行链路里；问卷渲染与答题解析都读 questions[]。
        for (String legacy : List.of("question", "reason", "choices", "defaultChoice", "options", "allowFreeText")) {
            askReq.remove(legacy);
        }
        if (isCancelled(run.getId())) return;
        AgentAskUserEntity ask = new AgentAskUserEntity();
        ask.setId(payloads.id("ask"));
        ask.setRunId(run.getId());
        ask.setSessionId(session.getId());
        ask.setUserId(session.getUserId());
        ask.setRequestJson(payloads.writeJson(askReq));
        ask.setAnswerJson(null);
        ask.setStatus("pending");
        ask.setCreatedAt(Instant.now());

        run.setStatus("waiting_user");
        run.setResultJson(payloads.writeJson(Map.of(
                "askUserId", ask.getId(), "tool", ASK_USER_TOOL,
                "callId", askEx.getCallId() == null ? "" : askEx.getCallId())));
        run.setFinishedAt(null);
        if (runs.finish(run) == 0) return;

        asks.insert(ask);
        Map<String, Object> askMsg = new HashMap<>();
        askMsg.put("text", questions.stream()
                .map((question) -> String.valueOf(question.get("question")))
                .collect(Collectors.joining("；")));
        askMsg.put("askUserId", ask.getId());
        askMsg.put("tool", ASK_USER_TOOL);
        askMsg.put("callId", askEx.getCallId());
        askMsg.put("request", askReq);
        turnMessages.insert(session, "ask_user", askMsg, null, null, null, Instant.now());

        Map<String, Object> askUser = payloads.toAskUser(ask);
        bus.publish(run.getId(), "ask_user.requested", Map.of("askUser", askUser));
        bus.publish(run.getId(), "run.waiting_user", Map.of("askUserId", ask.getId()));
    }

    /** Single-shot dial-tone fallback when the react runtime fails; keeps the turn usable. */
    private void dialToneFallback(AgentSessionEntity session, AgentRunEntity run,
                                  String fallbackText, List<Map<String, String>> history,
                                  Exception reactError) {
        if (isCancelled(run.getId())) return;
        try {
            AgentDialTonePort.ChatResult llm = dialTone.chat(session.getUserId(), session.getModelId(), fallbackText, history);
            if (isCancelled(run.getId())) return;
            run.setStatus("succeeded");
            run.setResultJson(payloads.writeJson(Map.of("text", llm.text(), "live", true,
                    "runtime", "dialtone-fallback")));
            run.setFinishedAt(Instant.now());
            if (runs.finish(run) == 0) return;

            Map<String, Object> assistantContent = new HashMap<>();
            assistantContent.put("text", llm.text());
            assistantContent.put("live", llm.live());
            assistantContent.put("runtime", "dialtone-fallback");
            assistantContent.put("providerId", llm.providerId());
            assistantContent.put("modelId", llm.modelId());
            assistantContent.put("protocol", llm.protocol());
            assistantContent.put("reactError", payloads.safeMessage(reactError));
            AgentMessageEntity assistant = turnMessages.insert(session, "assistant", assistantContent,
                    null, llm.inputTokens(), llm.outputTokens(), Instant.now());

            bus.publish(run.getId(), "assistant.message",
                    StudioAgentTurnMessages.assistantMessageEvent(assistant, llm.text(), 0));
            bus.publish(run.getId(), "run.succeeded", Map.of());
        } catch (Exception dialToneError) {
            // 双路都失败也要留下完整堆栈——run.error_message 只存摘要，排查靠这里。
            log.error("dialtone fallback also failed runId={}", run.getId(), dialToneError);
            failRun(run, "LLM_ERROR", payloads.safeMessage(reactError));
        }
    }

    private void failRun(AgentRunEntity run, String code, String message) {
        if (isCancelled(run.getId())) return;
        run.setStatus("failed");
        run.setErrorCode(code);
        run.setErrorMessage(message);
        run.setResultJson(payloads.writeJson(Map.of("error", message)));
        run.setFinishedAt(Instant.now());
        if (runs.finish(run) == 0) return;
        Map<String, Object> errContent = Map.of("text", "模型调用失败：" + message, "live", false);
        // Fail with a best-effort assistant note; message insert needs a session we may not have.
        if (run.getSessionId() != null && !run.getSessionId().isBlank()) {
            AgentSessionEntity session = sessions.findById(run.getSessionId());
            if (session != null) {
                turnMessages.insert(session, "assistant", errContent, null, null, null, Instant.now());
            }
        }
        bus.publish(run.getId(), "run.failed", Map.of("code", code, "message", message));
    }

    private boolean isCancelled(String runId) {
        AgentRunEntity current = runs.findById(runId);
        return current != null && "cancelled".equals(current.getStatus());
    }

    private String ensureAi4jSessionId(AgentSessionEntity session) {
        if (session.getAi4jSessionId() != null && !session.getAi4jSessionId().isBlank()) {
            return session.getAi4jSessionId();
        }
        String ai4jSessionId = "ai4j_" + session.getId();
        session.setAi4jSessionId(ai4jSessionId);
        sessions.updateAi4jSessionId(session.getId(), session.getUserId(), ai4jSessionId, Instant.now());
        return ai4jSessionId;
    }

    private static Integer toInt(Long value) {
        return value == null ? null : Math.toIntExact(value);
    }

    private void touchSession(AgentSessionEntity session) {
        sessions.updateStatus(session.getId(), session.getUserId(), "active", Instant.now());
    }
}
