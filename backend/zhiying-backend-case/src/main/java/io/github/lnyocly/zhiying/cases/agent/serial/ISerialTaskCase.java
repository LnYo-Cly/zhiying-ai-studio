package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.api.agent.dto.EpisodeTaskResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialTasksResponseDTO;

import java.util.List;
import java.util.Map;

public interface ISerialTaskCase {

    /** Serial aggregate: per-episode status + progress + inline evidence, derived from generation rows. */
    SerialTasksResponseDTO listEpisodes(String projectId);

    /**
     * Idempotently create the season task (when {@code season} is present:
     * {title?, requirement, plan?}) and the season's episode tasks
     * ({@code [{index:int>=1,title?,brief?}]}); returns the refreshed aggregate.
     * Re-declaring an episode never resets it (title/brief refresh only).
     */
    SerialTasksResponseDTO fanOut(String projectId, Map<String, Object> season,
                                  List<Map<String, Object>> episodes, String scopeKey);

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

    /**
     * Scheduled crash-window repair: RUNNING episodes whose generations are all
     * terminal get their missing rollup; REVIEW episodes that received new work
     * go back to RUNNING. Idempotent; returns the number of repaired episodes.
     */
    int recover();
}
