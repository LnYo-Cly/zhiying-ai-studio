package io.github.lnyocly.zhiying.studio.agent.api;

public record AskUserAnswerRequest(
        String optionId,
        String freeText
) {
}
