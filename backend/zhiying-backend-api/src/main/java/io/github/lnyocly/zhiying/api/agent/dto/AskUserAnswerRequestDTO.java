package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

/**
 * ask_user 答题请求。answers[] 为问卷形态（每题一项，多选题 optionIds 多值）；
 * optionId/freeText 为旧单题形态，二者取其一，answers 优先。
 */
public record AskUserAnswerRequestDTO(
        String optionId,
        String freeText,
        List<AnswerItem> answers
) {
    public record AnswerItem(String questionId, List<String> optionIds, String freeText) {
    }
}
