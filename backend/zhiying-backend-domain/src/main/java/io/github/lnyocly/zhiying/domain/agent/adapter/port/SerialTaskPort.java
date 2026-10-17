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
     * Idempotently create the season task (when {@code season} is non-null) and the
     * season's episode tasks. {@code season} is {@code {title?, requirement, plan?}};
     * {@code episodes} entries are {@code {index:int>=1, title?, brief?}}. Re-declaring
     * an existing episode keeps its state and only refreshes its title/brief when
     * supplied. Returns the season progress view (season + episodes).
     */
    Map<String, Object> fanOutEpisodes(String projectId, Map<String, Object> season,
                                       List<Map<String, Object>> episodes, String scopeKey);

    /**
     * Season progress: season view + episodeCount/doneCount/currentIndex + per-episode
     * rows including title/brief (episodes with no generation rows are included).
     */
    Map<String, Object> seasonProgress(String projectId);
}
