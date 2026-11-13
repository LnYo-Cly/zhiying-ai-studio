package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Y3-PR1: the host result is a projection of ai4j AgentResult. Cache, reasoning
 * and total buckets must survive it; dropping them is why the usage panel used
 * to show zeros.
 */
class StudioHarnessSliceSupportProjectionTest {

    @Test
    void keepsCacheReasoningAndTotalTokens() {
        io.github.lnyocly.ai4j.agent.AgentResult ai4j = io.github.lnyocly.ai4j.agent.AgentResult.builder()
                .outputText("done")
                .steps(2)
                .inputTokens(100L)
                .outputTokens(20L)
                .totalTokens(210L)
                .cacheReadInputTokens(80L)
                .cacheCreationInputTokens(10L)
                .reasoningTokens(5L)
                .rawResponse(Map.of("finishReason", "end_turn"))
                .build();

        AgentRuntimePort.AgentResult mapped = StudioHarnessSliceSupport.projectResult(ai4j);

        assertEquals("done", mapped.outputText());
        assertEquals(2, mapped.steps());
        assertEquals(100L, mapped.inputTokens());
        assertEquals(20L, mapped.outputTokens());
        assertEquals(80L, mapped.cacheReadInputTokens());
        assertEquals(10L, mapped.cacheCreationInputTokens());
        assertEquals(5L, mapped.reasoningTokens());
        assertEquals(210L, mapped.totalTokens());
        assertEquals("end_turn", mapped.stopReason());
    }

    @Test
    void unmeasuredCacheStaysNull() {
        io.github.lnyocly.ai4j.agent.AgentResult ai4j = io.github.lnyocly.ai4j.agent.AgentResult.builder()
                .outputText("done")
                .inputTokens(100L)
                .outputTokens(20L)
                .rawResponse(Map.of("finishReason", "end_turn"))
                .build();

        AgentRuntimePort.AgentResult mapped = StudioHarnessSliceSupport.projectResult(ai4j);

        assertNull(mapped.cacheReadInputTokens());
        assertNull(mapped.cacheCreationInputTokens());
        assertNull(mapped.reasoningTokens());
        assertNull(mapped.totalTokens());
    }
}
