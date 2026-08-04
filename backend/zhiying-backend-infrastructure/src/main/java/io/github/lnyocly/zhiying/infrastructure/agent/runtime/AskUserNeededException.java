package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.agent.subagent.HandoffPolicyException;

import java.util.List;
import java.util.Map;

/**
 * Host pause signal for ask_user tool (Claude Code AskUserQuestion style).
 * Extends HandoffPolicyException so ai4j ReAct rethrows instead of converting to TOOL_ERROR.
 */
public class AskUserNeededException extends HandoffPolicyException {

    private final String callId;
    private final String question;
    private final String reason;
    private final List<String> choices;
    private final String defaultChoice;
    private final String argumentsRaw;
    private final Map<String, Object> requestEnvelope;

    public AskUserNeededException(
            String callId,
            String question,
            String reason,
            List<String> choices,
            String defaultChoice,
            String argumentsRaw,
            Map<String, Object> requestEnvelope
    ) {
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
