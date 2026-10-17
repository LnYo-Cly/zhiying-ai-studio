package io.github.lnyocly.zhiying.api.agent.dto;

/**
 * Season (serial) task view: the requirement's durable home plus the season plan
 * the episode tasks were fanned out from (P3 entry B). Absent when a project has
 * only per-episode tasks (P1/P2 style fan-out without a season task).
 */
public record SerialSeasonResponseDTO(
        String taskId,
        String projectId,
        String title,
        /** Original one-sentence requirement, verbatim. */
        String requirement,
        /** Season plan: genre/style/characters/duration/aspect etc., written by the agent. */
        String plan,
        Integer episodeCount
) {
}
