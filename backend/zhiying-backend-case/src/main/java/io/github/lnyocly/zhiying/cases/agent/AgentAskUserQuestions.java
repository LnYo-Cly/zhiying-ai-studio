package io.github.lnyocly.zhiying.cases.agent;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * ask_user 信封 → 问卷结构：{id, question, reason?, options[{id,label,value?}],
 * allowFreeText, multiple?, defaultChoice?}。旧行的顶层单题快照合成 questions[]。
 */
final class AgentAskUserQuestions {

    private AgentAskUserQuestions() {
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> normalize(Map<String, Object> askReq) {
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
}
