package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.agent.tool.ToolExecutor;
import io.github.lnyocly.ai4j.platform.openai.tool.Tool;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Project-local ask_user function-call (Claude Code AskUserQuestion analogue).
 * Model calls tool -> host pauses -> FE answers -> resume with user content.
 */
public class HostAskUserToolExecutor implements ToolExecutor {

    public static final String TOOL_NAME = "ask_user";

    private final ObjectMapper objectMapper;

    public HostAskUserToolExecutor(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public static Tool toolSpec() {
        Tool.Function.Property question = new Tool.Function.Property();
        question.setType("string");
        question.setDescription("The exact question to show the user");

        Tool.Function.Property reason = new Tool.Function.Property();
        reason.setType("string");
        reason.setDescription("Why this answer is required before continuing");

        Tool.Function.Property choiceItem = new Tool.Function.Property();
        choiceItem.setType("string");
        choiceItem.setDescription("One short answer choice");

        Tool.Function.Property choices = new Tool.Function.Property();
        choices.setType("array");
        choices.setDescription("Optional short choices for the host UI");
        choices.setItems(choiceItem);

        Tool.Function.Property defaultChoice = new Tool.Function.Property();
        defaultChoice.setType("string");
        defaultChoice.setDescription("Optional recommended default choice");

        Tool.Function.Property blocking = new Tool.Function.Property();
        blocking.setType("boolean");
        blocking.setDescription("Whether the host should pause the agent until the user answers");

        Map<String, Tool.Function.Property> properties = new LinkedHashMap<>();
        properties.put("question", question);
        properties.put("reason", reason);
        properties.put("choices", choices);
        properties.put("defaultChoice", defaultChoice);
        properties.put("blocking", blocking);

        Tool.Function.Parameter parameters = new Tool.Function.Parameter();
        parameters.setType("object");
        parameters.setProperties(properties);
        parameters.setRequired(List.of("question"));

        Tool.Function function = new Tool.Function();
        function.setName(TOOL_NAME);
        function.setDescription(
                "Ask the application user a structured clarification question when missing information "
                        + "blocks a safe next action. Prefer concise choices. The host will pause and resume "
                        + "after the user answers (like Claude Code AskUserQuestion)."
        );
        function.setParameters(parameters);

        Tool tool = new Tool();
        tool.setType("function");
        tool.setFunction(function);
        return tool;
    }

    @Override
    public String execute(AgentToolCall call) {
        if (call == null || !TOOL_NAME.equals(call.getName())) {
            throw new IllegalArgumentException("unsupported tool: " + (call == null ? null : call.getName()));
        }
        String raw = call.getArguments() == null ? "{}" : call.getArguments();
        Map<String, Object> args;
        try {
            args = objectMapper.readValue(raw, new TypeReference<>() {
            });
        } catch (Exception ex) {
            args = Map.of("question", raw);
        }

        String question = stringVal(args.get("question"));
        if (question == null || question.isBlank()) {
            question = "请补充必要信息后继续。";
        }
        String reason = stringVal(args.get("reason"));
        String defaultChoice = stringVal(args.get("defaultChoice"));
        List<String> choices = toStringList(args.get("choices"));

        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("type", "ai4j.ask_user.request");
        envelope.put("source", "tool");
        envelope.put("tool", TOOL_NAME);
        envelope.put("status", "pending_user_input");
        envelope.put("hostAction", "render_question_to_user");
        envelope.put("blocking", true);
        envelope.put("callId", call.getCallId());
        envelope.put("question", question);
        if (reason != null) envelope.put("reason", reason);
        if (defaultChoice != null) envelope.put("defaultChoice", defaultChoice);
        if (!choices.isEmpty()) envelope.put("choices", choices);
        envelope.put("argumentsRaw", raw);

        // Interrupt the HTTP agent turn so the host can collect UI input (web-safe pause).
        throw new AgentRuntimePort.AgentUserInputRequiredException(
                call.getCallId(),
                question,
                reason,
                choices,
                defaultChoice,
                raw,
                envelope
        );
    }

    private static String stringVal(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static List<String> toStringList(Object value) {
        List<String> out = new ArrayList<>();
        if (value instanceof List<?> list) {
            for (Object item : list) {
                if (item != null) out.add(String.valueOf(item));
            }
        }
        return out;
    }
}
