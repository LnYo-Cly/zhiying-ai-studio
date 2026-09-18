package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.agent.tool.ToolExecutor;
import io.github.lnyocly.ai4j.platform.openai.tool.Tool;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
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
        question.setDescription("The exact question to show the user (legacy single-question form; prefer questions[])");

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

        Tool.Function.Property questionItem = new Tool.Function.Property();
        questionItem.setType("object");
        questionItem.setDescription("One structured question: {question: string (required), reason?: string, "
                + "choices?: string[], defaultChoice?: string, multiple?: boolean (allow choosing several choices)}");

        Tool.Function.Property questions = new Tool.Function.Property();
        questions.setType("array");
        questions.setDescription("1-4 structured questions to ask the user in one batch. Prefer this over the "
                + "top-level single-question fields whenever several clarifications are needed at once");
        questions.setItems(questionItem);

        Map<String, Tool.Function.Property> properties = new LinkedHashMap<>();
        properties.put("questions", questions);
        properties.put("question", question);
        properties.put("reason", reason);
        properties.put("choices", choices);
        properties.put("defaultChoice", defaultChoice);
        properties.put("blocking", blocking);

        Tool.Function.Parameter parameters = new Tool.Function.Parameter();
        parameters.setType("object");
        parameters.setProperties(properties);
        parameters.setRequired(List.of());

        Tool.Function function = new Tool.Function();
        function.setName(TOOL_NAME);
        function.setDescription(
                "Ask the application user structured clarification questions when missing information "
                        + "blocks a safe next action. Split multiple clarifications into questions[] items: "
                        + "one short question per item with 2-4 concise choices; never enumerate sub-questions "
                        + "or numbered lists inside a single question string. The host will pause and resume "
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

        List<Map<String, Object>> questions = parseQuestions(args);
        Map<String, Object> first = questions.get(0);
        String question = stringVal(first.get("question"));
        String reason = stringVal(first.get("reason"));
        String defaultChoice = stringVal(first.get("defaultChoice"));
        List<String> choices = choiceLabels(first.get("choices"));

        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("type", "ai4j.ask_user.request");
        envelope.put("source", "tool");
        envelope.put("tool", TOOL_NAME);
        envelope.put("status", "pending_user_input");
        envelope.put("hostAction", "render_question_to_user");
        envelope.put("blocking", true);
        envelope.put("callId", call.getCallId());
        envelope.put("questions", questions);
        // 顶层单题字段保留为首题快照（老消费者兼容；权威结构是 questions）。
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

    /** questions[] 优先（裁到 4 题）；否则由顶层单题字段合成一题；始终至少一题。 */
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> parseQuestions(Map<String, Object> args) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (args.get("questions") instanceof List<?> list) {
            Deque<Object> queue = new ArrayDeque<>(list);
            while (!queue.isEmpty()) {
                Object item = queue.pollFirst();
                if (!(item instanceof Map<?, ?> map)) continue;
                // 模型偶发把后续问题链进 {"item": {...}}：排回队首按序展开为下一题。
                if (map.get("item") instanceof Map<?, ?> nested) queue.offerFirst(nested);
                String question = stringVal(map.get("question"));
                if (question == null || question.isBlank()) continue;
                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("question", question);
                if (stringVal(map.get("reason")) != null) entry.put("reason", stringVal(map.get("reason")));
                if (!toChoicePairs(map.get("choices")).isEmpty()) entry.put("choices", toChoicePairs(map.get("choices")));
                if (stringVal(map.get("defaultChoice")) != null) entry.put("defaultChoice", stringVal(map.get("defaultChoice")));
                if (Boolean.TRUE.equals(map.get("multiple"))) entry.put("multiple", true);
                out.add(entry);
            }
        }
        if (out.isEmpty()) {
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("question", stringVal(args.get("question")) == null || stringVal(args.get("question")).isBlank()
                    ? "请补充必要信息后继续。" : stringVal(args.get("question")));
            if (stringVal(args.get("reason")) != null) entry.put("reason", stringVal(args.get("reason")));
            if (!toChoicePairs(args.get("choices")).isEmpty()) entry.put("choices", toChoicePairs(args.get("choices")));
            if (stringVal(args.get("defaultChoice")) != null) entry.put("defaultChoice", stringVal(args.get("defaultChoice")));
            out.add(entry);
        }
        return out.size() > 4 ? new ArrayList<>(out.subList(0, 4)) : out;
    }

    private static String stringVal(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    /** 归一化后的 choices → 顶层快照用的用户可读 label 列表。 */
    @SuppressWarnings("unchecked")
    private static List<String> choiceLabels(Object choices) {
        if (!(choices instanceof List<?> list)) return List.of();
        List<String> out = new ArrayList<>();
        for (Object item : list) {
            if (item instanceof Map<?, ?> map && map.get("label") != null) {
                out.add(String.valueOf(map.get("label")));
            } else if (item != null) {
                out.add(String.valueOf(item));
            }
        }
        return out;
    }

    /**
     * 模型高频把选项写成 {"label": "展示文本", "value": "机器 token"} 或 {"value": "..."}：
     * 归一化为 [{label, value}]——label 给用户看、value 是模型自设计的答案 token；
     * 纯字符串项 label=value。
     */
    private static List<Map<String, String>> toChoicePairs(Object value) {
        List<Map<String, String>> out = new ArrayList<>();
        if (value instanceof List<?> list) {
            for (Object item : list) {
                appendChoicePair(out, item);
            }
        } else if (value instanceof Map<?, ?> map && map.size() == 1) {
            // 模型偶发把 schema 形态写进参数（choices: {"item": [...]}）：解包唯一列表值。
            for (Object inner : map.values()) {
                if (inner instanceof List<?>) return toChoicePairs(inner);
            }
        }
        return out;
    }

    /** Map 项拆出 label/value，item 链递归展开为独立选项；非 Map 项 label=value。 */
    private static void appendChoicePair(List<Map<String, String>> out, Object item) {
        if (item == null) return;
        if (item instanceof Map<?, ?> map) {
            Object label = firstNonNull(map.get("label"), map.get("text"), map.get("choice"), map.get("value"));
            Object value = firstNonNull(map.get("value"), map.get("choice"), map.get("label"), map.get("text"));
            if (label != null) {
                String labelText = String.valueOf(label);
                out.add(Map.of("label", labelText, "value", value == null ? labelText : String.valueOf(value)));
            }
            appendChoicePair(out, map.get("item"));
            return;
        }
        String text = String.valueOf(item);
        out.add(Map.of("label", text, "value", text));
    }

    private static Object firstNonNull(Object... candidates) {
        for (Object candidate : candidates) {
            if (candidate != null) return candidate;
        }
        return null;
    }
}
