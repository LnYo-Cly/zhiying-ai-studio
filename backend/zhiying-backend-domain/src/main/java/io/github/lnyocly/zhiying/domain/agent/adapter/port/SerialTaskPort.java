package io.github.lnyocly.zhiying.domain.agent.adapter.port;

import java.util.List;
import java.util.Map;

/**
 * Season-level operations the Studio Agent tools need (P2 serial fan-out).
 * Implemented by the serial use case; consumed by host tool executors.
 * Views are plain maps so the domain stays free of API DTOs.
 */
public interface SerialTaskPort {

    /**
     * Idempotently create the season's episode tasks. {@code episodes} entries are
     * {@code {index:int>=1, title?:string}}; re-declaring an existing episode only
     * returns it (never resets its state). Returns the season progress view.
     */
    Map<String, Object> fanOutEpisodes(String projectId, List<Map<String, Object>> episodes, String scopeKey);

    /**
     * Season progress: episodeCount/doneCount/currentIndex + per-episode rows
     * (including episodes that have no generation rows yet).
     */
    Map<String, Object> seasonProgress(String projectId);
}
