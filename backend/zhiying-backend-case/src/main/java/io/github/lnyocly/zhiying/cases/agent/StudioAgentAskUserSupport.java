package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AskUserAnswerRequestDTO;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** ask_user 题面/答案纯函数：兼容旧单题 snapshot 与 questions[]。 */
final class StudioAgentAskUserSupport {
    private StudioAgentAskUserSupport() {
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> questions(String requestJson, StudioAgentPayloadMapper payloads) {
        Map<String, Object> request = payloads.readJson(requestJson);
        if (request.get("questions") instanceof List<?> list) {
            return (List<Map<String, Object>>) list;
        }
        Map<String, Object> single = new LinkedHashMap<>();
        single.put("question", request.get("question"));
        if (request.get("options") instanceof List<?> options) single.put("options", options);
        return List.of(single);
    }

    static List<AskUserAnswerRequestDTO.AnswerItem> normalizeAnswers(AskUserAnswerRequestDTO request) {
        if (request.answers() != null && !request.answers().isEmpty()) return request.answers();
        return List.of(new AskUserAnswerRequestDTO.AnswerItem(
                null,
                request.optionId() == null ? null : List.of(request.optionId()),
                request.freeText()));
    }

    /** 落库 answerJson + resume 展示文本。 */
    static Map.Entry<Map<String, Object>, String> packAnswer(
            AskUserAnswerRequestDTO request,
            List<AskUserAnswerRequestDTO.AnswerItem> answers,
            List<Map<String, Object>> questions
    ) {
        Map<String, Object> answer = new HashMap<>();
        boolean legacySingle = answers.size() == 1 && answers.get(0).questionId() == null;
        if (legacySingle) {
            if (request.optionId() != null) answer.put("optionId", request.optionId());
            if (request.freeText() != null) answer.put("freeText", request.freeText());
        } else {
            List<Map<String, Object>> items = new ArrayList<>();
            for (AskUserAnswerRequestDTO.AnswerItem item : answers) {
                Map<String, Object> entry = new LinkedHashMap<>();
                if (item.questionId() != null) entry.put("questionId", item.questionId());
                if (item.optionIds() != null) entry.put("optionIds", item.optionIds());
                if (item.freeText() != null) entry.put("freeText", item.freeText());
                items.add(entry);
            }
            answer.put("answers", items);
        }
        List<String> lines = new ArrayList<>();
        for (AskUserAnswerRequestDTO.AnswerItem item : answers) {
            lines.add(answerText(questions, item, !legacySingle));
        }
        String text = String.join("\n", lines);
        if (text.isBlank()) text = "已回答";
        return Map.entry(answer, text);
    }

    private static String answerText(List<Map<String, Object>> questions, AskUserAnswerRequestDTO.AnswerItem item, boolean withQuestion) {
        Map<String, Object> question = questions.stream()
                .filter((candidate) -> item.questionId() == null || item.questionId().equals(candidate.get("id")))
                .findFirst().orElse(null);
        List<String> parts = new ArrayList<>();
        if (item.optionIds() != null) {
            for (String optionId : item.optionIds()) parts.add(optionLabel(question, optionId));
        }
        if (item.freeText() != null && !item.freeText().isBlank()) parts.add(item.freeText());
        String value = String.join("、", parts);
        return withQuestion && question != null ? question.get("question") + "：" + value : value;
    }

    private static String optionLabel(Map<String, Object> question, String optionId) {
        if (question != null && question.get("options") instanceof List<?> options) {
            return options.stream()
                    .filter((option) -> option instanceof Map<?, ?> map && optionId.equals(map.get("id")))
                    .map((option) -> String.valueOf(((Map<?, ?>) option).get("label")))
                    .findFirst().orElse(optionId);
        }
        return optionId;
    }
}
