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
            List<String> selectedSkillNames
    ) {}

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
}
