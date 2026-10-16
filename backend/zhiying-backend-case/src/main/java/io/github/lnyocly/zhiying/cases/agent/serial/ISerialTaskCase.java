package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.api.agent.dto.EpisodeTaskResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialTasksResponseDTO;

public interface ISerialTaskCase {

    /** Serial aggregate: per-episode status + progress + inline evidence, derived from generation rows. */
    SerialTasksResponseDTO listEpisodes(String projectId);

    /**
     * Episode review verdict. Pass requires REVIEW with zero blockers (all
     * shots terminal, none failed); fail returns the episode to PLANNING.
     */
    EpisodeTaskResponseDTO verdict(String episodeTaskId, boolean approved, String note);

    /**
     * Worker hook after one generation reaches terminal state: when the whole
     * episode is terminal the task moves to REVIEW and review evidence is
     * recorded. Best-effort; the caller swallows failures.
     */
    void rollupOnTerminal(String projectId, String idempotencyKey);
}
