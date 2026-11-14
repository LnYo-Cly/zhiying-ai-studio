package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.agent.util.AgentInputItem;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.AgentExecutionStatus;
import io.github.lnyocly.ai4j.agent.AgentRequest;
import io.github.lnyocly.ai4j.agent.AgentSession;
import io.github.lnyocly.ai4j.agent.control.AgentHostInputException;
import io.github.lnyocly.ai4j.agent.event.AgentListener;
import io.github.lnyocly.ai4j.agent.permission.AgentApprovalRequiredException;
import io.github.lnyocly.ai4j.agent.session.AgentSessionSnapshot;
import io.github.lnyocly.ai4j.agent.session.AgentSessionStore;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.harness.HarnessAdapterExecution;
import io.github.lnyocly.ai4j.harness.HarnessAdapterState;
import io.github.lnyocly.ai4j.harness.HarnessCommandGateway;
import io.github.lnyocly.ai4j.harness.HarnessExecutionAdapterSession;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.ai4j.harness.HarnessRunResult;
import io.github.lnyocly.ai4j.harness.HarnessRunStatus;
import io.github.lnyocly.ai4j.harness.WaitRecord;
import io.github.lnyocly.ai4j.harness.WaitType;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import io.github.lnyocly.zhiying.infrastructure.agent.replay.PerRunJsonlCaptureSink;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * H1 wiring for the ai4j-harness durable execution wrapper around the studio
 * ReAct runtime. The harness owns Execution/lease/wait/checkpoint lifecycle;
 * this file owns the per-turn live context the adapter needs but the ledger
 * must not persist (route, agent, SSE listener) plus pure result mapping.
 */
final class StudioHarnessSliceSupport {
    static final String ADAPTER_TYPE = "zhiying-studio-agent";
    static final String HARNESS_ID = "zhiying-studio";
    static final String TASK_PREFIX = "studio:";

    private StudioHarnessSliceSupport() {
    }

    /** Live per-turn context registered by chat(); never written to the harness ledger. */
    record LiveSlice(AgentRuntimePort.ChatRequest request,
                     Agent agent,
                     ModelProtocol protocol,
                     AgentListener listener,
                     AgentReasoningOverlay.ReasoningSetting reasoning) {
    }

    /**
     * One bounded adapter session: opens no resources itself; run() executes a
     * single ai4j slice and snapshot() exports the durable recovery payload.
     */
    static final class SliceSession implements HarnessExecutionAdapterSession {
        private final LiveSlice slice;
        private final AgentSession session;
        private final PerRunJsonlCaptureSink captureSink;
        private final HarnessExecutionContext harnessContext;

        SliceSession(LiveSlice slice, AgentSession session, PerRunJsonlCaptureSink captureSink,
                     HarnessExecutionContext harnessContext) {
            this.slice = slice;
            this.session = session;
            this.captureSink = captureSink;
            this.harnessContext = harnessContext;
        }

        @Override
        public HarnessAdapterExecution run(AgentRequest request) throws Exception {
            // H5: publish the per-execution context so whitelisted harness_*
            // management tools resolve against this execution's durable scope.
            StudioHarnessRuntime.set(harnessContext);
            try {
                io.github.lnyocly.ai4j.agent.AgentResult result =
                        session.runStreamResult(applySliceDefaults(request), slice.listener());
                session.save();
                if (result != null && result.getExecutionStatus() == AgentExecutionStatus.WAITING) {
                    // Async tool boundary (H4): a non-null requested wait id steers the
                    // outcome to a durable Wait(ASYNC_OPERATION) instead of the generic
                    // EXTERNAL_EVENT fallback the harness uses for waitId-less results.
                    return HarnessAdapterExecution.builder()
                            .status(AgentExecutionStatus.WAITING)
                            .outputText(result.getOutputText())
                            .waitId(result.getWaitId() == null || result.getWaitId().isBlank()
                                    ? newWaitId() : result.getWaitId())
                            .operationId(result.getOperationId())
                            .build();
                }
                return HarnessAdapterExecution.builder()
                        .status(AgentExecutionStatus.COMPLETED)
                        .outputText(result == null ? null : result.getOutputText())
                        .result(result == null ? null : projectResult(result))
                        .build();
            } catch (AgentHostInputException | AgentRuntimePort.AgentUserInputRequiredException
                     | AgentApprovalRequiredException pause) {
                // ai4j control-flow pause: persist partial memory so the resumed
                // slice keeps context, then let the harness record the wait.
                try {
                    session.save();
                } catch (Exception ignored) {
                    // still surface the pause to the harness
                }
                throw pause;
            } catch (Exception failure) {
                AgentReasoningOverlay.warnRejectedParameter(failure, slice); throw failure;
            } finally {
                StudioHarnessRuntime.clear();
            }
        }

        private AgentRequest applySliceDefaults(AgentRequest request) {
            return StudioHarnessSliceSupport.applySliceDefaults(request, slice.request());
        }

        /** Durable recovery payload for a later open(); session memory stays in ai4j_agent_session. */
        @Override
        public HarnessAdapterState snapshot() {
            AgentRuntimePort.ChatRequest request = slice.request();
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("ai4jSessionId", request.ai4jSessionId());
            payload.put("userId", request.userId());
            payload.put("workspaceId", request.workspaceId());
            payload.put("sessionId", request.sessionId());
            payload.put("providerId", request.providerId());
            payload.put("modelId", request.modelId());
            payload.put("protocol", request.protocol());
            payload.put("selectedSkillNames", request.selectedSkillNames() == null
                    ? List.of() : List.copyOf(request.selectedSkillNames()));
            return HarnessAdapterState.builder()
                    .adapterType(ADAPTER_TYPE)
                    .sessionId(request.ai4jSessionId())
                    .payload(payload)
                    .build();
        }

        @Override
        public void close() {
            if (captureSink != null) {
                captureSink.closeRun(session.getRunId());
            }
        }
    }

    /**
     * The harness builds a bare AgentRequest on the deliver path; restore the
     * host turn's skill selection and run/session correlation ids when absent
     * so a resumed slice keeps its tools and trace/run attribution.
     */
    static AgentRequest applySliceDefaults(AgentRequest request,
                                           AgentRuntimePort.ChatRequest chat) {
        if (request == null || chat == null) {
            return request;
        }
        boolean needsSkills = (request.getSelectedSkills() == null || request.getSelectedSkills().isEmpty())
                && chat.selectedSkillNames() != null && !chat.selectedSkillNames().isEmpty();
        Map<String, Object> metadata = request.getMetadata();
        boolean needsRun = chat.runId() != null && !chat.runId().isBlank()
                && (metadata == null || metadata.get(AgentRequest.METADATA_KEY_RUN_ID) == null);
        boolean needsSession = chat.sessionId() != null && !chat.sessionId().isBlank()
                && (metadata == null || metadata.get(AgentRequest.METADATA_KEY_SESSION_ID) == null);
        if (!needsSkills && !needsRun && !needsSession) {
            return request;
        }
        AgentRequest.AgentRequestBuilder builder = request.toBuilder();
        if (needsSkills) {
            builder.selectedSkills(List.copyOf(chat.selectedSkillNames()));
        }
        if (needsRun || needsSession) {
            Map<String, Object> merged = new LinkedHashMap<>();
            if (metadata != null) {
                merged.putAll(metadata);
            }
            if (needsRun) {
                merged.put(AgentRequest.METADATA_KEY_RUN_ID, chat.runId());
            }
            if (needsSession) {
                merged.put(AgentRequest.METADATA_KEY_SESSION_ID, chat.sessionId());
            }
            builder.metadata(merged);
        }
        return builder.build();
    }

    /**
     * Parsed + validated recovery spec from a durable adapter snapshot.
     * Only non-secret route metadata is persisted; credentials are re-resolved
     * by the caller for {@link #userId} (the original owner) at open() time.
     */
    record RecoveredSlice(String ai4jSessionId, String userId, String workspaceId,
                          String sessionId, String providerId, String modelId,
                          String protocolWire, ModelProtocol protocol,
                          List<String> selectedSkillNames) {
        /** Host request rebuilt for the recovered slice; no live turn fields exist. */
        AgentRuntimePort.ChatRequest toChatRequest() {
            return new AgentRuntimePort.ChatRequest(ai4jSessionId, userId, workspaceId,
                    sessionId, null, providerId, modelId, protocolWire, null, null,
                    selectedSkillNames);
        }
    }

    /**
     * Validate a durable snapshot for reopening {@code scope}: adapter type must be ours,
     * required fields present, and the state must belong to this session. Any violation
     * is an explicit failure — recovery never guesses or silently degrades.
     */
    static RecoveredSlice parseRecoveryState(HarnessAdapterState state, String scope) {
        if (state == null || !ADAPTER_TYPE.equals(state.getAdapterType())) {
            throw new IllegalStateException(
                    "no durable studio slice state to recover session " + scope);
        }
        Map<String, Object> payload = state.getPayload() == null ? Map.of() : state.getPayload();
        String ai4jSessionId = textOrNull(payload.get("ai4jSessionId"));
        String userId = textOrNull(payload.get("userId"));
        String workspaceId = textOrNull(payload.get("workspaceId"));
        String sessionId = textOrNull(payload.get("sessionId"));
        String providerId = textOrNull(payload.get("providerId"));
        String modelId = textOrNull(payload.get("modelId"));
        String protocolWire = textOrNull(payload.get("protocol"));
        if (ai4jSessionId == null || userId == null || sessionId == null
                || providerId == null || modelId == null || protocolWire == null) {
            throw new IllegalStateException("corrupt durable slice state for session " + scope);
        }
        if (!sessionId.equals(scope)
                || (state.getSessionId() != null && !state.getSessionId().equals(ai4jSessionId))) {
            throw new IllegalStateException(
                    "durable slice state belongs to a different session: " + scope);
        }
        ModelProtocol protocol = ModelProtocol.fromWireOrNull(protocolWire);
        if (protocol == null) {
            throw new IllegalStateException("corrupt durable slice state protocol for session " + scope);
        }
        List<String> skills = List.of();
        if (payload.get("selectedSkillNames") instanceof List<?> names) {
            List<String> parsed = new ArrayList<>();
            for (Object name : names) {
                if (name != null) {
                    parsed.add(String.valueOf(name));
                }
            }
            skills = List.copyOf(parsed);
        }
        return new RecoveredSlice(ai4jSessionId, userId, workspaceId, sessionId,
                providerId, modelId, protocolWire, protocol, skills);
    }

    /** Fresh wait id requested by the adapter; the harness persists it verbatim. */
    static String newWaitId() {
        return "wait_" + java.util.UUID.randomUUID().toString().replace("-", "");
    }

    /** Latest OPEN resumable wait (USER_INPUT, APPROVAL or ASYNC_OPERATION) in scope, or null. */
    static WaitRecord findOpenResumableWait(HarnessCommandGateway gateway, String scopeKey) {
        WaitRecord latest = null;
        for (WaitRecord wait : gateway.listOpenWaitsInScope(scopeKey)) {
            if (wait == null || (wait.getType() != WaitType.USER_INPUT
                    && wait.getType() != WaitType.APPROVAL
                    && wait.getType() != WaitType.ASYNC_OPERATION)) {
                continue;
            }
            if (latest == null || wait.getCreatedAtEpochMs() >= latest.getCreatedAtEpochMs()) {
                latest = wait;
            }
        }
        return latest;
    }

    /** OPEN ASYNC_OPERATION wait in one session scope ({waitId, operationId, executionId}), or null. */
    static Map<String, Object> findOpenAsyncWait(HarnessCommandGateway gateway, String scopeKey) {
        WaitRecord latest = null;
        for (WaitRecord wait : gateway.listOpenWaitsInScope(scopeKey)) {
            if (wait == null || wait.getType() != WaitType.ASYNC_OPERATION) {
                continue;
            }
            if (latest == null || wait.getCreatedAtEpochMs() >= latest.getCreatedAtEpochMs()) {
                latest = wait;
            }
        }
        return asyncWaitView(latest);
    }

    /**
     * Cross-scope lookup for the generation worker: the OPEN ASYNC_OPERATION wait whose
     * operationId equals the task id, as {waitId, sessionId, executionId}, or null.
     */
    static Map<String, Object> findAsyncWaitByOperationId(HarnessCommandGateway gateway,
                                                          String operationId) {
        if (operationId == null || operationId.isBlank()) {
            return null;
        }
        for (WaitRecord wait : gateway.listOpenWaits()) {
            if (wait == null || wait.getType() != WaitType.ASYNC_OPERATION
                    || !operationId.equals(wait.getOperationId())) {
                continue;
            }
            var execution = gateway.getExecution(wait.getExecutionId());
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("waitId", wait.getWaitId());
            out.put("operationId", wait.getOperationId());
            out.put("executionId", wait.getExecutionId());
            out.put("sessionId", execution == null ? null : execution.getScopeKey());
            return out;
        }
        return null;
    }

    private static Map<String, Object> asyncWaitView(WaitRecord wait) {
        if (wait == null) {
            return null;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("waitId", wait.getWaitId());
        out.put("operationId", wait.getOperationId());
        out.put("executionId", wait.getExecutionId());
        return out;
    }

    /** Wait status name owned by one session scope, or null when absent/foreign. */
    static String waitStatus(HarnessCommandGateway gateway, String scopeKey, String waitId) {
        if (waitId == null || waitId.isBlank()) {
            return null;
        }
        WaitRecord wait = gateway.getWait(waitId);
        if (wait == null) {
            return null;
        }
        io.github.lnyocly.ai4j.harness.ExecutionRecord execution =
                gateway.getExecution(wait.getExecutionId());
        if (execution == null || !scopeKey.equals(execution.getScopeKey())) {
            return null;
        }
        return wait.getStatus() == null ? null : wait.getStatus().name();
    }

    /** Latest execution across the session's task epochs: {status, outputText, ...}, or null. */
    static Map<String, Object> latestExecutionInfo(HarnessCommandGateway gateway, String sessionId) {
        String base = TASK_PREFIX + sessionId;
        io.github.lnyocly.ai4j.harness.ExecutionRecord latest = null;
        for (io.github.lnyocly.ai4j.harness.ExecutionRecord candidate : gateway.listExecutions()) {
            // Task epochs mint "<base>:<suffix>" after a cancellation (see newRunRequest).
            if (candidate == null || !(base.equals(candidate.getTaskId())
                    || (candidate.getTaskId() != null && candidate.getTaskId().startsWith(base + ":")))) {
                continue;
            }
            if (latest == null || candidate.getUpdatedAtEpochMs() >= latest.getUpdatedAtEpochMs()) {
                latest = candidate;
            }
        }
        if (latest == null) {
            return null;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("executionId", latest.getExecutionId());
        out.put("status", latest.getStatus() == null ? null : latest.getStatus().name());
        out.put("outputText", latest.getOutputText());
        out.put("waitId", latest.getWaitId());
        out.put("operationId", latest.getOperationId());
        return out;
    }

    /** OPEN APPROVAL waits in one session scope, mapped for the host approval API. */
    static List<Map<String, Object>> listPendingApprovals(HarnessCommandGateway gateway,
                                                          String scopeKey) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (WaitRecord wait : gateway.listOpenWaitsInScope(scopeKey)) {
            if (wait == null || wait.getType() != WaitType.APPROVAL) {
                continue;
            }
            out.add(approvalView(wait));
        }
        return out;
    }

    /** One OPEN APPROVAL wait in scope, or null when absent/resolved/foreign. */
    static Map<String, Object> findPendingApproval(HarnessCommandGateway gateway,
                                                   String scopeKey, String waitId) {
        for (Map<String, Object> view : listPendingApprovals(gateway, scopeKey)) {
            if (waitId != null && waitId.equals(view.get("waitId"))) {
                return view;
            }
        }
        return null;
    }

    /**
     * The durable wait payload is the approval card contract: toolName/callId plus the
     * raw tool-call arguments JSON the host renders and re-verifies before applying.
     */
    private static Map<String, Object> approvalView(WaitRecord wait) {
        Map<String, Object> payload = wait.getPayload() == null ? Map.of() : wait.getPayload();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("waitId", wait.getWaitId());
        out.put("executionId", wait.getExecutionId());
        out.put("toolName", payload.get("toolName"));
        out.put("callId", payload.get("callId"));
        out.put("arguments", payload.get("arguments"));
        out.put("createdAtEpochMs", wait.getCreatedAtEpochMs());
        return out;
    }

    /**
     * ai4j {@code AgentResult} -> host result. Cache/reasoning/total buckets are
     * carried through verbatim (null = provider did not report it); the case layer
     * needs them for agent_message and the usage surface.
     */
    static AgentRuntimePort.AgentResult projectResult(io.github.lnyocly.ai4j.agent.AgentResult result) {
        if (result == null) {
            return new AgentRuntimePort.AgentResult(null, null, null, null);
        }
        return new AgentRuntimePort.AgentResult(
                result.getOutputText(), result.getSteps(),
                result.getInputTokens(), result.getOutputTokens(),
                result.getCacheReadInputTokens(), result.getCacheCreationInputTokens(),
                result.getReasoningTokens(), result.getTotalTokens(),
                AgentStopReason.of(result.getRawResponse()));
    }

    /**
     * Map a bounded harness result back onto the AgentRuntimePort contract:
     * COMPLETED -> adapter result, WAITING -> rebuilt ask_user exception,
     * anything else -> explicit failure.
     */
    static AgentRuntimePort.AgentResult mapResult(HarnessRunResult result,
                                                  HarnessCommandGateway gateway) {
        if (result == null) {
            throw new IllegalStateException("studio agent harness returned no result");
        }
        if (result.getStatus() == HarnessRunStatus.COMPLETED) {
            if (result.getAdapterResult() instanceof AgentRuntimePort.AgentResult agentResult) {
                return agentResult;
            }
            // Idempotent re-read of a delivered wait exposes outputText only.
            return new AgentRuntimePort.AgentResult(result.getOutputText(), null, null, null);
        }
        if (result.getStatus() == HarnessRunStatus.WAITING) {
            WaitRecord wait = result.getWaitId() == null
                    ? null : gateway.getWait(result.getWaitId());
            if (wait != null && wait.getType() == WaitType.APPROVAL) {
                throw approvalException(wait);
            }
            if (wait != null && wait.getType() == WaitType.ASYNC_OPERATION) {
                throw new AgentRuntimePort.AgentAsyncOperationException(wait.getWaitId(), wait.getOperationId(),
                        wait.getPayload() == null ? null : textOrNull(wait.getPayload().get("toolName")), wait.getPayload());
            }
            throw askException(wait);
        }
        throw new IllegalStateException("studio agent harness slice failed: "
                + (result.getError() == null ? result.getStatus() : result.getError()));
    }

    /** Rebuild the host pause exception from the durable wait's stored ask_user envelope. */
    @SuppressWarnings("unchecked")
    static AgentRuntimePort.AgentUserInputRequiredException askException(WaitRecord wait) {
        Map<String, Object> payload = wait == null ? null : wait.getPayload();
        Object raw = payload == null ? null : payload.get("request");
        if (!(raw instanceof Map)) {
            throw new IllegalStateException("studio harness wait without ask_user envelope: "
                    + (wait == null ? null : wait.getWaitId()));
        }
        Map<String, Object> envelope = (Map<String, Object>) raw;
        List<String> choices = new ArrayList<>();
        if (envelope.get("choices") instanceof List<?> list) {
            for (Object item : list) {
                if (item != null) {
                    choices.add(String.valueOf(item));
                }
            }
        }
        return new AgentRuntimePort.AgentUserInputRequiredException(
                textOrNull(envelope.get("callId")),
                textOrNull(envelope.get("question")),
                textOrNull(envelope.get("reason")),
                choices,
                textOrNull(envelope.get("defaultChoice")),
                textOrNull(envelope.get("argumentsRaw")),
                envelope
        );
    }

    /** Rebuild the host approval exception from the durable wait's tool-call fields. */
    static AgentRuntimePort.AgentApprovalRequiredException approvalException(WaitRecord wait) {
        Map<String, Object> payload = wait.getPayload();
        if (payload == null || payload.get("toolName") == null) {
            throw new IllegalStateException("studio harness wait without approval payload: "
                    + wait.getWaitId());
        }
        return new AgentRuntimePort.AgentApprovalRequiredException(
                wait.getWaitId(),
                textOrNull(payload.get("toolName")),
                textOrNull(payload.get("callId")),
                payload.get("arguments") == null ? null : String.valueOf(payload.get("arguments")));
    }

    /**
     * APPROVAL delivery: rewrite the suspended call's tool output inside the durable
     * ai4j session memory to the harness marker (granted -> retry, denied -> do not
     * retry) so the resumed slice sees the decision as tool output, not user text.
     * Returns true when the marker was written.
     */
    static boolean patchApprovalToolOutput(AgentSessionStore sessionStore,
                                           HarnessAdapterState state,
                                           WaitRecord wait, boolean approved,
                                           String deliveryJson) {
        if (state == null || state.getPayload() == null || wait == null
                || wait.getPayload() == null) {
            return false;
        }
        String ai4jSessionId = textOrNull(state.getPayload().get("ai4jSessionId"));
        Object rawCallId = wait.getPayload().get(AgentToolCall.METADATA_KEY_PARENT_CALL_ID);
        if (rawCallId == null) {
            rawCallId = wait.getPayload().get("callId");
        }
        String callId = textOrNull(rawCallId);
        if (ai4jSessionId == null || callId == null) {
            return false;
        }
        AgentSessionSnapshot snapshot = sessionStore.load(ai4jSessionId);
        if (snapshot == null || snapshot.getMemory() == null
                || snapshot.getMemory().getItems() == null) {
            return false;
        }
        String output = approved
                ? "HARNESS_APPROVAL_GRANTED: you MUST re-invoke the same approved tool call now "
                        + "to complete the operation; do not answer in text instead. delivery=" + deliveryJson
                : "HARNESS_APPROVAL_DENIED: do not retry the denied tool call. delivery=" + deliveryJson;
        for (Object item : snapshot.getMemory().getItems()) {
            if (item instanceof Map<?, ?> entry
                    && "function_call_output".equals(String.valueOf(entry.get("type")))
                    && callId.equals(String.valueOf(entry.get("call_id")))) {
                @SuppressWarnings("unchecked")
                Map<String, Object> mutable = (Map<String, Object>) item;
                mutable.put("output", output);
                sessionStore.save(snapshot);
                return true;
            }
        }
        return false;
    }

    /**
     * ASYNC_OPERATION delivery (H4): rewrite the pending function_call_output whose
     * submitted payload carries this wait's operationId so the resumed model reads
     * the terminal generation result as tool output. Adapter-created waits carry no
     * payload, so the operationId embedded in the output is the match key.
     */
    static boolean patchAsyncToolOutput(AgentSessionStore sessionStore,
                                        HarnessAdapterState state,
                                        WaitRecord wait, String deliveryJson) {
        if (state == null || state.getPayload() == null || wait == null
                || wait.getOperationId() == null || wait.getOperationId().isBlank()) {
            return false;
        }
        String ai4jSessionId = textOrNull(state.getPayload().get("ai4jSessionId"));
        if (ai4jSessionId == null || sessionStore == null) {
            return false;
        }
        AgentSessionSnapshot snapshot = sessionStore.load(ai4jSessionId);
        if (snapshot == null || snapshot.getMemory() == null
                || snapshot.getMemory().getItems() == null) {
            return false;
        }
        String operationId = wait.getOperationId();
        for (Object item : snapshot.getMemory().getItems()) {
            // The match must hit the PENDING tool output ({"status":"submitted",...}),
            // never an earlier approval marker that merely mentions the taskId.
            if (item instanceof Map<?, ?> entry
                    && "function_call_output".equals(String.valueOf(entry.get("type")))
                    && isPendingAsyncOutput(String.valueOf(entry.get("output")), operationId)) {
                @SuppressWarnings("unchecked")
                Map<String, Object> mutable = (Map<String, Object>) item;
                mutable.put("output", deliveryJson);
                sessionStore.save(snapshot);
                return true;
            }
        }
        return false;
    }

    /** The durable pending handle this execution parked on: a JSON tool output with status=submitted. */
    private static boolean isPendingAsyncOutput(String output, String operationId) {
        String trimmed = output == null ? "" : output.strip();
        return trimmed.startsWith("{")
                && trimmed.contains("\"status\":\"submitted\"")
                && trimmed.contains(operationId);
    }

    private static String textOrNull(Object value) {
        return value == null || String.valueOf(value).isBlank() ? null : String.valueOf(value);
    }

    /** 纯文本输入保持 String；带附图时打成 ai4j 多模态 user 消息（input_text + input_image）。 */
    static Object agentInput(AgentRuntimePort.ChatRequest request) {
        List<String> images = request.userImageDataUris();
        return images == null || images.isEmpty() ? request.userText()
                : AgentInputItem.message("user", request.userText(), images.toArray(String[]::new));
    }
}
