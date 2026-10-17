package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;

public record SerialTasksResponseDTO(
        String projectId,
        /** Season task (requirement + plan); null when no season task exists yet. */
        SerialSeasonResponseDTO season,
        int episodeCount,
        int doneCount,
        List<EpisodeTaskResponseDTO> episodes
) {
}
