package io.github.lnyocly.zhiying.api.agent.dto;

import java.util.List;
import java.util.Map;

/** Season fan-out request: the episodes to create (idempotent per index). */
public record SerialFanOutRequestDTO(
        String projectId,
        List<Map<String, Object>> episodes
) {
}
