package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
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
import java.util.ArrayList;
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
    private final AgentMessageRepository messages;
    private final AgentRunRepository runs;
    private final AgentAskUserRepository asks;
    private final AgentDialTonePort dialTone;
    private final AgentRuntimePort reactGateway;
    private final CreditCaseImpl creditService;
    private final StudioAgentPayloadMapper payloads;
    private final AgentRunEventBus bus;

    StudioAgentTurnRunner(AgentSessionRepository sessions, AgentMessageRepository messages,
                          AgentRunRepository runs, AgentAskUserRepository asks,
                          AgentDialTonePort dialTone, AgentRuntimePort reactGateway,
                          CreditCaseImpl creditService, StudioAgentPayloadMapper payloads,
                          AgentRunEventBus bus) {
        this.sessions = sessions;
        this.messages = messages;
        this.runs = runs;
        this.asks = asks;
        this.dialTone = dialTone;
        this.reactGateway = reactGateway;
        this.creditService = creditService;
        this.payloads = payloads;
        this.bus = bus;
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
                        approvalFallbackText(grant)),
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
        runInternal(session, run, null,
                new ResumeTurn(null, waitDelivery, null,
                        "生成任务「" + waitDelivery.get("taskId") + "」已结束，请基于结果继续。"),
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
        List<Map<String, String>> history = buildFallbackHistory(session);
        Map<String, Object> turnSnapshot = resume != null
                ? resume.workspaceSnapshot() : request.workspaceSnapshot();

        try {
            AgentTurnContext.set(new AgentTurnContext(
                    session.getUserId(), session.getWorkspaceId(), session.getId(), turnSnapshot,
                    resume == null ? null : resume.grant(),
                    StudioAgentPermission.read(payloads, session),
                    turnSnapshot != null && Boolean.TRUE.equals(turnSnapshot.get("opening"))));
            // 快照段状态（lambda 持有，数组作可变容器）。
            StringBuilder[] textSegment = { new StringBuilder() };
            int[] segmentIndex = { 0 };
            AgentRuntimePort.ChatRequest chatRequest = new AgentRuntimePort.ChatRequest(
                    ai4jSessionId,
                    session.getUserId(),
                    session.getWorkspaceId(),
                    session.getId(),
                    run.getId(),
                    session.getProviderId(),
                    session.getModelId(),
                    session.getProtocol(),
                    resume == null ? withAttachmentContext(request) : null,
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
            String text = payloads.normalizeAssistantText(agentResult.outputText());
            Map<String, Object> assistantContent = assistantContent(session, ai4jSessionId, agentResult, text);

            List<Map<String, Object>> parts = collector.parts();
            // content.text is derived: prefer the folded text parts, fall back to the final output.
            AgentMessageEntity assistant = insertMessage(session, "assistant", assistantContent,
                    parts.isEmpty() ? null : payloads.writeJson(parts),
                    agentResult.inputTokens() == null ? null : Math.toIntExact(agentResult.inputTokens()),
                    agentResult.outputTokens() == null ? null : Math.toIntExact(agentResult.outputTokens()),
                    Instant.now());

            if (isCancelled(run.getId())) return;
            run.setStatus("succeeded");
            if (chatCost > 0) {
                creditService.deduct(session.getUserId(), chatCost, "agent_turn", run.getId());
            }
            run.setResultJson(payloads.writeJson(Map.of(
                    "text", text, "live", true, "runtime", "react", "ai4jSessionId", ai4jSessionId)));
            run.setFinishedAt(Instant.now());
            if (runs.finish(run) == 0) return;

            bus.publish(run.getId(), "sources.message", Map.of("sources", List.of()));
            bus.publish(run.getId(), "assistant.message", Map.of(
                    "messageId", assistant.getId(),
                    "text", text,
                    "tokenInput", agentResult.inputTokens() == null ? 0 : agentResult.inputTokens(),
                    "tokenOutput", agentResult.outputTokens() == null ? 0 : agentResult.outputTokens()));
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

    /**
     * 事件→SSE/收折管道（契约 §12.1/§12.2）：tool/task 事件切段；快照按 partId
     * 下发，FE 与 collector 以替换语义归并（不再逐事件净化——跨事件信封逐片段处理必然失效）。
     */
    private void forwardEvent(AgentSessionEntity session, AgentRunEntity run,
                              AgentPartsCollector collector, StringBuilder[] textSegment,
                              int[] segmentIndex, AgentRuntimePort.AgentStreamEvent event) {
        String type = event.type();
        if (type.startsWith("tool.") || type.startsWith("task.")) {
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

    /** What the model sees when a resumed turn crashes before the runtime could continue. */
    private static String approvalFallbackText(AgentTurnContext.ApprovalGrant grant) {
        return grant != null && grant.approved()
                ? "用户批准了工具调用「" + grant.toolName() + "」，请继续。"
                : "用户拒绝了工具调用「" + (grant == null ? "" : grant.toolName()) + "」。";
    }

    private void handleAskUser(AgentSessionEntity session, AgentRunEntity run,
                               AgentRuntimePort.AgentUserInputRequiredException askEx) {
        Map<String, Object> askReq = new HashMap<>(askEx.getRequestEnvelope());
        List<Map<String, Object>> questions = normalizeQuestions(askReq);
        askReq.put("questions", questions);
        // 顶层单题快照只活在运行链路里；问卷渲染与答题解析都读 questions[]。
        for (String legacy : List.of("question", "reason", "choices", "defaultChoice", "options", "allowFreeText")) {
            askReq.remove(legacy);
        }
        AgentAskUserEntity ask = new AgentAskUserEntity();
        ask.setId(payloads.id("ask"));
        ask.setRunId(run.getId());
        ask.setSessionId(session.getId());
        ask.setUserId(session.getUserId());
        ask.setRequestJson(payloads.writeJson(askReq));
        ask.setAnswerJson(null);
        ask.setStatus("pending");
        ask.setCreatedAt(Instant.now());
        asks.insert(ask);

        Map<String, Object> askMsg = new HashMap<>();
        askMsg.put("text", questions.stream()
                .map((question) -> String.valueOf(question.get("question")))
                .collect(Collectors.joining("；")));
        askMsg.put("askUserId", ask.getId());
        askMsg.put("tool", ASK_USER_TOOL);
        askMsg.put("callId", askEx.getCallId());
        askMsg.put("request", askReq);
        insertMessage(session, "ask_user", askMsg, null, null, null, Instant.now());

        run.setStatus("waiting_user");
        run.setResultJson(payloads.writeJson(Map.of(
                "askUserId", ask.getId(), "tool", ASK_USER_TOOL,
                "callId", askEx.getCallId() == null ? "" : askEx.getCallId())));
        run.setFinishedAt(null);
        if (runs.finish(run) == 0) return;

        Map<String, Object> askUser = payloads.toAskUser(ask);
        bus.publish(run.getId(), "ask_user.requested", Map.of("askUser", askUser));
        bus.publish(run.getId(), "run.waiting_user", Map.of("askUserId", ask.getId()));
    }

    /** 信封 questions[]（无则由单题快照合成）→ 问卷结构 {id, question, reason?, options[{id,label,value?}], allowFreeText, defaultChoice?}。 */
    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> normalizeQuestions(Map<String, Object> askReq) {
        List<Map<String, Object>> raw = askReq.get("questions") instanceof List<?> list
                ? (List<Map<String, Object>>) list : List.of();
        if (raw.isEmpty()) {
            Map<String, Object> single = new LinkedHashMap<>();
            single.put("question", askReq.get("question") == null ? "请补充必要信息后继续。" : askReq.get("question"));
            if (askReq.get("reason") != null) single.put("reason", askReq.get("reason"));
            if (askReq.get("choices") != null) single.put("choices", askReq.get("choices"));
            if (askReq.get("defaultChoice") != null) single.put("defaultChoice", askReq.get("defaultChoice"));
            raw = List.of(single);
        }
        List<Map<String, Object>> out = new ArrayList<>();
        int index = 0;
        for (Map<String, Object> question : raw) {
            Object text = question.get("question");
            if (text == null || String.valueOf(text).isBlank()) continue;
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("id", "q_" + index++);
            entry.put("question", String.valueOf(text));
            if (question.get("reason") != null) entry.put("reason", String.valueOf(question.get("reason")));
            List<Map<String, String>> options = new ArrayList<>();
            if (question.get("choices") instanceof List<?> choiceList) {
                int optionIndex = 0;
                for (Object choice : choiceList) {
                    Map<String, String> option = toOption(choice, "opt_" + optionIndex);
                    if (option == null) continue;
                    optionIndex++;
                    options.add(option);
                }
            }
            entry.put("options", options);
            entry.put("allowFreeText", true);
            if (question.get("defaultChoice") != null) entry.put("defaultChoice", String.valueOf(question.get("defaultChoice")));
            if (Boolean.TRUE.equals(question.get("multiple"))) entry.put("multiple", true);
            out.add(entry);
        }
        if (out.isEmpty()) {
            Map<String, Object> fallback = new LinkedHashMap<>();
            fallback.put("id", "q_0");
            fallback.put("question", "请补充必要信息后继续。");
            fallback.put("options", List.of());
            fallback.put("allowFreeText", true);
            out.add(fallback);
        }
        return out;
    }

    /**
     * 选择项 → {id, label, value?}：Map 项拆出用户可读 label 与模型自设计的 value
     * （机器 token 如模型 slug/节点 ID，仅与 label 不同时落盘）；字符串项 label=value。
     */
    private static Map<String, String> toOption(Object choice, String id) {
        String label;
        String value;
        if (choice instanceof Map<?, ?> map) {
            label = firstString(map.get("label"), map.get("text"), map.get("choice"), map.get("value"));
            value = firstString(map.get("value"), map.get("choice"), map.get("label"), map.get("text"));
        } else if (choice == null) {
            return null;
        } else {
            label = value = String.valueOf(choice);
        }
        if (label == null || label.isBlank()) return null;
        Map<String, String> option = new LinkedHashMap<>();
        option.put("id", id);
        option.put("label", label);
        if (value != null && !value.equals(label)) option.put("value", value);
        return option;
    }

    private static String firstString(Object... candidates) {
        for (Object candidate : candidates) {
            if (candidate != null && !String.valueOf(candidate).isBlank()) return String.valueOf(candidate);
        }
        return null;
    }

    /** Single-shot dial-tone fallback when the react runtime fails; keeps the turn usable. */
    private void dialToneFallback(AgentSessionEntity session, AgentRunEntity run,
                                  String fallbackText, List<Map<String, String>> history,
                                  Exception reactError) {
        try {
            AgentDialTonePort.ChatResult llm = dialTone.chat(session.getUserId(), session.getModelId(), fallbackText, history);
            Map<String, Object> assistantContent = new HashMap<>();
            assistantContent.put("text", llm.text());
            assistantContent.put("live", llm.live());
            assistantContent.put("runtime", "dialtone-fallback");
            assistantContent.put("providerId", llm.providerId());
            assistantContent.put("modelId", llm.modelId());
            assistantContent.put("protocol", llm.protocol());
            assistantContent.put("reactError", payloads.safeMessage(reactError));
            AgentMessageEntity assistant = insertMessage(session, "assistant", assistantContent,
                    null, llm.inputTokens(), llm.outputTokens(), Instant.now());

            if (isCancelled(run.getId())) return;
            run.setStatus("succeeded");
            run.setResultJson(payloads.writeJson(Map.of("text", llm.text(), "live", true,
                    "runtime", "dialtone-fallback")));
            run.setFinishedAt(Instant.now());
            if (runs.finish(run) == 0) return;

            bus.publish(run.getId(), "assistant.message",
                    Map.of("messageId", assistant.getId(), "text", llm.text()));
            bus.publish(run.getId(), "run.succeeded", Map.of());
        } catch (Exception dialToneError) {
            // 双路都失败也要留下完整堆栈——run.error_message 只存摘要，排查靠这里。
            log.error("dialtone fallback also failed runId={}", run.getId(), dialToneError);
            failRun(run, "LLM_ERROR", payloads.safeMessage(reactError));
        }
    }

    private void failRun(AgentRunEntity run, String code, String message) {
        if (isCancelled(run.getId())) return;
        Map<String, Object> errContent = Map.of("text", "模型调用失败：" + message, "live", false);
        // Fail with a best-effort assistant note; message insert needs a session we may not have.
        if (run.getSessionId() != null && !run.getSessionId().isBlank()) {
            AgentSessionEntity session = sessions.findById(run.getSessionId());
            if (session != null) {
                insertMessage(session, "assistant", errContent, null, null, null, Instant.now());
            }
        }
        run.setStatus("failed");
        run.setErrorCode(code);
        run.setErrorMessage(message);
        run.setResultJson(payloads.writeJson(Map.of("error", message)));
        run.setFinishedAt(Instant.now());
        if (runs.finish(run) == 0) return;
        bus.publish(run.getId(), "run.failed", Map.of("code", code, "message", message));
    }

    private boolean isCancelled(String runId) {
        AgentRunEntity current = runs.findById(runId);
        return current != null && "cancelled".equals(current.getStatus());
    }

    /**
     * 附件（契约 §2.4 attachments：node/asset）与世界书设定转成 agent 可读的 user 附加段：
     * 节点从 workspaceSnapshot 取标题；资产仅带 id（资产名不在快照内）；
     * 世界书条目全量拼入（@标题 只是注意力引导，无需特判）。
     */
    static String withAttachmentContext(SendMessageRequestDTO request) {
        StringBuilder sb = new StringBuilder();
        if (request.attachments() != null && !request.attachments().isEmpty()) {
            Map<String, String> nodeTitles = new HashMap<>();
            Object nodes = request.workspaceSnapshot() == null ? null : request.workspaceSnapshot().get("nodes");
            if (nodes instanceof List<?> list) {
                for (Object item : list) {
                    if (item instanceof Map<?, ?> node && node.get("id") != null && node.get("title") != null) {
                        nodeTitles.put(String.valueOf(node.get("id")), String.valueOf(node.get("title")));
                    }
                }
            }
            for (SendMessageRequestDTO.Attachment attachment : request.attachments()) {
                if (sb.isEmpty()) sb.append("\n\n[用户引用]\n");
                if ("node".equals(attachment.kind()) && attachment.nodeId() != null) {
                    sb.append("- 画布节点「").append(nodeTitles.getOrDefault(attachment.nodeId(), attachment.nodeId()))
                            .append("」(id=").append(attachment.nodeId()).append(")\n");
                } else if ("asset".equals(attachment.kind()) && attachment.assetId() != null) {
                    sb.append("- 资产 id=").append(attachment.assetId()).append("\n");
                }
            }
        }
        appendWorldbookContext(request, sb);
        return sb.isEmpty() ? request.text() : request.text() + sb;
    }

    /** 世界书设定段：快照 worldbookEntries 整段拼入；条目数超快照上限时注明截断。 */
    private static void appendWorldbookContext(SendMessageRequestDTO request, StringBuilder sb) {
        if (request.workspaceSnapshot() == null
                || !(request.workspaceSnapshot().get("worldbookEntries") instanceof List<?> entries)
                || entries.isEmpty()) {
            return;
        }
        if (sb.isEmpty()) sb.append("\n\n");
        sb.append("[世界书设定] 用户可能用 @标题 指代这些设定：\n");
        for (Object item : entries) {
            if (item instanceof Map<?, ?> entry && entry.get("title") != null) {
                sb.append("- ").append(entry.get("title"))
                        .append("（").append(text(entry.get("kind"))).append("）：")
                        .append(text(entry.get("summary"))).append(" ").append(text(entry.get("details")))
                        .append("\n");
            }
        }
        int total = request.workspaceSnapshot().get("worldbookEntryCount") instanceof Number count
                ? count.intValue() : entries.size();
        if (total > entries.size()) {
            sb.append("（世界书共 ").append(total).append(" 条，快照仅含前 ").append(entries.size()).append(" 条）\n");
        }
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private Map<String, Object> assistantContent(AgentSessionEntity session, String ai4jSessionId,                                                 AgentRuntimePort.AgentResult agentResult, String text) {
        Map<String, Object> assistantContent = new HashMap<>();
        assistantContent.put("text", text);
        assistantContent.put("live", true);
        assistantContent.put("runtime", "react");
        assistantContent.put("providerId", session.getProviderId());
        assistantContent.put("modelId", session.getModelId());
        assistantContent.put("protocol", session.getProtocol());
        assistantContent.put("ai4jSessionId", ai4jSessionId);
        assistantContent.put("steps", agentResult.steps());
        return assistantContent;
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

    private List<Map<String, String>> buildFallbackHistory(AgentSessionEntity session) {
        List<Map<String, String>> history = new ArrayList<>();
        for (AgentMessageEntity prior : messages.listBySession(session.getId(), session.getUserId())) {
            Map<String, Object> content = payloads.readJson(prior.getContentJson());
            Object text = content.get("text");
            if (text == null) continue;
            if ("ask_user".equals(prior.getRole()) || "tool".equals(prior.getRole())
                    || "system".equals(prior.getRole())) {
                continue;
            }
            String role = "assistant".equals(prior.getRole()) ? "assistant" : "user";
            history.add(Map.of("role", role, "content", String.valueOf(text)));
        }
        return history;
    }

    private AgentMessageEntity insertMessage(AgentSessionEntity session, String role,
                                             Map<String, Object> content, String partsJson,
                                             Integer tokenIn, Integer tokenOut, Instant createdAt) {
        AgentMessageEntity entity = new AgentMessageEntity();
        entity.setId(payloads.id("msg"));
        entity.setSessionId(session.getId());
        entity.setUserId(session.getUserId());
        entity.setRole(role);
        entity.setContentJson(payloads.writeJson(content));
        entity.setPartsJson(partsJson);
        entity.setTokenInput(tokenIn);
        entity.setTokenOutput(tokenOut);
        entity.setCreatedAt(createdAt);
        messages.insert(entity);
        return entity;
    }

    private void touchSession(AgentSessionEntity session) {
        sessions.updateStatus(session.getId(), session.getUserId(), "active", Instant.now());
    }
}
