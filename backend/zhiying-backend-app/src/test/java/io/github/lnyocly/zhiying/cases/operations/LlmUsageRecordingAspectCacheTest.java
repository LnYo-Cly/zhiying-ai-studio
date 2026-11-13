package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Y3-PR1: llm_usage_daily.cache_tokens is the sum of provider-reported cache
 * read + cache write; a provider that reports neither must stay null, never 0.
 */
class LlmUsageRecordingAspectCacheTest {

    @Test
    void sumsReadAndCreationBuckets() {
        AgentRuntimePort.AgentResult result = new AgentRuntimePort.AgentResult(
                "ok", 1, 100L, 20L, 80L, 10L, 5L, 110L, "end_turn");

        assertEquals(90L, LlmUsageRecordingAspect.cacheTokens(result));
    }

    @Test
    void missingBucketsStayNull() {
        AgentRuntimePort.AgentResult result = new AgentRuntimePort.AgentResult(
                "ok", 1, 100L, 20L, null, null, null, 120L, "end_turn");

        assertNull(LlmUsageRecordingAspect.cacheTokens(result));
    }

    @Test
    void partialBucketIsStillReported() {
        AgentRuntimePort.AgentResult result = new AgentRuntimePort.AgentResult(
                "ok", 1, 100L, 20L, null, 10L, null, 110L, "end_turn");

        assertEquals(10L, LlmUsageRecordingAspect.cacheTokens(result));
    }
}
