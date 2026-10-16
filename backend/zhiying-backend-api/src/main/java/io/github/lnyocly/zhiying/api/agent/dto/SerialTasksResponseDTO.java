package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

public record SerialTasksResponseDTO(
        String projectId,
        int episodeCount,
        int doneCount,
        List<EpisodeTaskResponseDTO> episodes
) {
}
