package io.github.lnyocly.zhiying.api.agent.dto;

public record EpisodeVerdictRequestDTO(
        boolean approved,
        String note
) {
}
