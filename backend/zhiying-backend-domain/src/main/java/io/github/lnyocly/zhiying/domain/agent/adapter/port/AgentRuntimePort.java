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
     * Cancel a still-OPEN APPROVAL wait owned by the session scope (run cancel path).
     * Cascades the harness wait + execution to CANCELLED; no-op when absent/resolved.
     */
    void cancelPendingApproval(String sessionId, String waitId);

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
                    protocol, userText, workspaceSnapshot, selectedSkillNames, null);
        }
    }

    record AgentResult(String outputText, Integer steps, Long inputTokens, Long outputTokens) {}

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
}
