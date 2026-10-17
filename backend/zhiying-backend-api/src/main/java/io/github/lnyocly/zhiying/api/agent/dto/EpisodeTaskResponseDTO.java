package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.Map;

public record EpisodeTaskResponseDTO(
        String taskId,
        String projectId,
        int episodeIndex,
        String episodeTitle,
        /** One-line story brief declared by the season plan (P3 entry B); null when not planned. */
        String episodeBrief,
        /** Fine episode status (open/planning/queued/running/review/done/cancelled). */
        String status,
        /** plan/canvas/media/review. */
        String phase,
        Integer shotCount,
        EpisodeProgressDTO progress,
        String verdictNote,
        String harnessStatus,
        Long updatedAtEpochMs,
        /** Review evidence document (P0 section 7), assembled inline. */
        Map<String, Object> evidence
) {
    public record EpisodeProgressDTO(int succeeded, int failed, int open, int total) {
    }
}
