package io.github.lnyocly.zhiying.domain.agent.adapter.port;

import java.util.List;
import java.util.Map;

/**
 * Read-only replay over captured agent node I/O records (studio-agent-api-v1 §11.2).
 * Implementations must not re-run tools, spend credits or trigger generation.
 */
public interface AgentReplayPort {

    /**
     * @throws IllegalStateException when no capture file exists for the run
     */
    List<Map<String, Object>> steps(String runId);
}
