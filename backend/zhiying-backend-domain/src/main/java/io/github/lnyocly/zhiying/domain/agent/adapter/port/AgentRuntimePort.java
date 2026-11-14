package io.github.lnyocly.zhiying.domain.agent.adapter.port;

import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

public interface AgentRuntimePort {
    default String unsupportedReason(String providerId, String protocol) {
        return unsupportedReason(providerId, protocol, null);
    }

    /** User-aware variant: BYOK credentials may satisfy a provider the platform row cannot. */
    String unsupportedReason(String providerId, String protocol, String userId);

    /**
     * Streams normalized agent events (already in studio-agent-api v1.1 SSE vocabulary) while
     * the turn runs; {@code listener} may be null for callers that only want the final result.
     */
    AgentResult chat(ChatRequest request, Consumer<AgentStreamEvent> listener) throws AgentUserInputRequiredException;

    /** OPEN APPROVAL waits in one session scope, as plain maps (waitId/toolName/callId/arguments/createdAt). */
    List<Map<String, Object>> listPendingApprovals(String sessionId);

    /** One OPEN APPROVAL wait owned by the session scope, or null. */
    Map<String, Object> findApprovalWait(String sessionId, String waitId);

    /**
     * Cancel a still-OPEN resumable wait (APPROVAL or ASYNC_OPERATION) owned by the
     * session scope (run cancel path). Cascades the harness wait + execution to
     * CANCELLED; no-op when absent/resolved.
     */
    void cancelOpenWait(String sessionId, String waitId);

    /**
     * OPEN ASYNC_OPERATION wait in one session scope as {waitId, operationId, executionId},
     * or null. Used by the sendMessage guard: a parked generation must never receive
     * a fresh user message.
     */
    Map<String, Object> findOpenAsyncWait(String sessionId);

    /**
     * Cross-scope async-wait lookup for the generation worker wake: the wait whose
     * operationId equals the generation task id, as {waitId, sessionId, executionId},
     * or null when absent/already resolved.
     */
    Map<String, Object> findAsyncWaitByOperationId(String operationId);

    /** Wait status for one session scope ("OPEN"/"DELIVERED"/"CANCELLED"), or null. */
    String waitStatus(String sessionId, String waitId);

    /**
     * Latest harness execution info for the session task ({status, outputText}), or null.
     * Used by the zombie-resume sweeper to decide whether re-driving is safe/needed.
     */
    Map<String, Object> latestExecutionInfo(String sessionId);

    /**
     * Re-drive the session's durable task (a READY delivered execution or a crashed
     * RUNNING one whose lease expired) without new input. The registered live slice
     * keeps SSE fan-out; when the execution already re-parked on a wait the result
     * maps back to the matching pause exception.
     */
    AgentResult resumeExecution(ChatRequest request, Consumer<AgentStreamEvent> listener);

    /**
     * Resolve an UNKNOWN harness execution (expired-lease zombie marked by the next
     * claim) to READY/SUCCEEDED/FAILED/CANCELLED. Scoped to the owning session;
     * the sweeper uses FAILED when the interrupted turn's side effects are unknown.
     */
    void reconcileExecution(String sessionId, String executionId, String resolution, String reason);

    /**
     * Episode-task host operations (P1 serial tasks). Episode tasks live in the
     * harness task table ({@code ep:{projectId}:{index}}) but are host-managed:
     * fine status travels in task metadata, the harness status only mirrors it.
     * All views are plain maps (taskId/status/phase/episodeIndex/episodeTitle/
     * shotCount/verdictNote/harnessStatus/updatedAtEpochMs).
     */

    /** Idempotent ensure of an episode task; returns its current view. */
    Map<String, Object> ensureEpisodeTask(String projectId, int episodeIndex, String title, String brief,
                                          String scopeKey);

    /** Current episode task view, or null when absent. */
    Map<String, Object> getEpisodeTask(String episodeTaskId);

    /**
     * Idempotent ensure of the season (serial) task that owns the requirement and
     * the season plan; returns its current view (taskId/projectId/title/requirement/
     * plan/episodeCount/updatedAtEpochMs). {@code season} carries title/requirement/plan.
     */
    Map<String, Object> ensureSeasonTask(String projectId, Map<String, Object> season, String scopeKey);

    /** Current season task view, or null when the project has no season task yet. */
    Map<String, Object> getSeasonTask(String projectId);

    /**
     * Durable harness evidence views for the admin audit surface, newest first:
     * evidenceId/taskId/kind/summary/actorKind/actorId/createdAtEpochMs.
     */
    List<Map<String, Object>> listEvidence(int limit);

    /**
     * Applies one SerialTaskPolicy event (fine-status transition + metadata
     * patch + harness mirror). Throws when the task is absent or the verdict
     * gate rejects; returns the updated view.
     */
    Map<String, Object> applyEpisodeEvent(String episodeTaskId, String event, Map<String, Object> patch);

    /** Records review evidence JSON (as summary) bound to the episode task. */
    void recordEpisodeEvidence(String episodeTaskId, String evidenceId, Map<String, Object> evidence);

    /**
     * All episode-task views of one project (P2 season view), ordered by episode
     * index. Includes episodes with no generation rows.
     */
    List<Map<String, Object>> listEpisodeTasks(String projectId);

    /** SSE-protocol event: type + payload exactly as defined in studio-agent-api-v1 §3/§10.2. */
    record AgentStreamEvent(String type, Map<String, Object> payload) {
    }

    record ChatRequest(
            String ai4jSessionId,
            String userId,
            String workspaceId,
            String sessionId,
            /** 宿主 agent_run.id；写入 ai4j 事件 runId，便于 trace span 与业务 run 对齐。 */
            String runId,
            String providerId,
            String modelId,
            String protocol,
            String userText,
            /**
             * 本回合用户附图（已按视觉能力内联为 data URI，由 case 层压缩与 MIME 归一）。
             * 非空时适配器把 userText 打成多模态 user 消息；空/null 保持纯文本输入。
             */
            List<String> userImageDataUris,
            Map<String, Object> workspaceSnapshot,
            List<String> selectedSkillNames,
            /**
             * Non-null only on an approval-resume turn: the durable decision payload
             * delivered to the OPEN APPROVAL wait ({@code waitId} must match).
             */
            Map<String, Object> waitDelivery
    ) {
        public ChatRequest(String ai4jSessionId, String userId, String workspaceId, String sessionId,
                           String runId, String providerId, String modelId, String protocol,
                           String userText, Map<String, Object> workspaceSnapshot,
                           List<String> selectedSkillNames) {
            this(ai4jSessionId, userId, workspaceId, sessionId, runId, providerId, modelId,
                    protocol, userText, null, workspaceSnapshot, selectedSkillNames, null);
        }
    }

    /**
     * One agent turn's outcome.
     *
     * <p>{@code stopReason} is the model's own end marker, normalized by the infrastructure
     * adapter (OpenAI {@code finish_reason} / Anthropic {@code stop_reason}); {@code null}
     * means the protocol never reports one. {@link #STOP_REASON_MISSING} means the turn
     * declared a marker but the stream ended without it.
     */
    record AgentResult(String outputText, Integer steps, Long inputTokens, Long outputTokens,
                       Long cacheReadInputTokens, Long cacheCreationInputTokens,
                       Long reasoningTokens, Long totalTokens, String stopReason) {

        /** 流式回合声明了结束标记位、却没有收到值：判为断流截断。 */
        public static final String STOP_REASON_MISSING = "missing";

        public AgentResult(String outputText, Integer steps, Long inputTokens, Long outputTokens) {
            this(outputText, steps, inputTokens, outputTokens, null, null, null, null, null);
        }

        /** Y3-1 兼容构造器：只要结束标记、还没有用量字段的调用方。 */
        public AgentResult(String outputText, Integer steps, Long inputTokens, Long outputTokens,
                           String stopReason) {
            this(outputText, steps, inputTokens, outputTokens, null, null, null, null, stopReason);
        }
    }

    class AgentUserInputRequiredException extends RuntimeException {
        private final String callId;
        private final String question;
        private final String reason;
        private final List<String> choices;
        private final String defaultChoice;
        private final String argumentsRaw;
        private final Map<String, Object> requestEnvelope;

        public AgentUserInputRequiredException(String callId, String question, String reason,
                                               List<String> choices, String defaultChoice,
                                               String argumentsRaw, Map<String, Object> requestEnvelope) {
            super("ask_user requires host-mediated user input");
            this.callId = callId;
            this.question = question;
            this.reason = reason;
            this.choices = choices;
            this.defaultChoice = defaultChoice;
            this.argumentsRaw = argumentsRaw;
            this.requestEnvelope = requestEnvelope;
        }

        public String getCallId() { return callId; }
        public String getQuestion() { return question; }
        public String getReason() { return reason; }
        public List<String> getChoices() { return choices; }
        public String getDefaultChoice() { return defaultChoice; }
        public String getArgumentsRaw() { return argumentsRaw; }
        public Map<String, Object> getRequestEnvelope() { return requestEnvelope; }
    }

    /** The harness suspended the turn on an APPROVAL wait; carries the durable wait fields. */
    class AgentApprovalRequiredException extends RuntimeException {
        private final String waitId;
        private final String toolName;
        private final String callId;
        private final String argumentsJson;

        public AgentApprovalRequiredException(String waitId, String toolName, String callId,
                                              String argumentsJson) {
            super("tool call requires host approval");
            this.waitId = waitId;
            this.toolName = toolName;
            this.callId = callId;
            this.argumentsJson = argumentsJson;
        }

        public String getWaitId() { return waitId; }
        public String getToolName() { return toolName; }
        public String getCallId() { return callId; }
        public String getArgumentsJson() { return argumentsJson; }
    }

    /** The harness suspended the turn on a durable ASYNC_OPERATION wait (e.g. generation task). */
    class AgentAsyncOperationException extends RuntimeException {
        private final String waitId;
        private final String operationId;
        private final String toolName;
        /** Durable wait payload; carries the pending tool output (batch vs single is read from it). */
        private final Map<String, Object> payload;

        public AgentAsyncOperationException(String waitId, String operationId, String toolName) {
            this(waitId, operationId, toolName, Map.of());
        }

        public AgentAsyncOperationException(String waitId, String operationId, String toolName,
                                            Map<String, Object> payload) {
            super("tool call parked on an async operation");
            this.waitId = waitId;
            this.operationId = operationId;
            this.toolName = toolName;
            this.payload = payload == null ? Map.of() : payload;
        }

        public String getWaitId() { return waitId; }
        public String getOperationId() { return operationId; }
        public String getToolName() { return toolName; }
        public Map<String, Object> getPayload() { return payload; }
    }

    /** The durable execution is actively claimed by another worker (lease still alive). */
    class ExecutionConflictException extends RuntimeException {
        public ExecutionConflictException(String message) {
            super(message);
        }
    }
}
