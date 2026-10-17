package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;
import java.util.Map;

/**
 * Season fan-out request: creates/updates the season task when {@code season} is
 * present, then the episodes (idempotent per index). Admin-side fan-out rarely
 * needs the season fields; the Studio Agent tool uses them for entry B.
 */
public record SerialFanOutRequestDTO(
        String projectId,
        Map<String, Object> season,
        List<Map<String, Object>> episodes
) {
}
