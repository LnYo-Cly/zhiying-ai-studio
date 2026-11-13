package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentMessageResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** Y3-PR1: the messages API carries the stored usage buckets and the turn's charged credits. */
class AgentMessageUsageMappingTest {

    @Test
    void mapsUsageBucketsAndTurnCredits() {
        AgentMessageEntity entity = new AgentMessageEntity();
        entity.setId("msg_1");
        entity.setSessionId("ses_1");
        entity.setRole("assistant");
        entity.setContentJson("{\"text\":\"hi\",\"runId\":\"run_1\"}");
        entity.setTokenInput(12340);
        entity.setTokenOutput(812);
        entity.setCacheReadTokens(9120);
        entity.setCacheCreationTokens(null);
        entity.setReasoningTokens(40);
        entity.setCreatedAt(Instant.now());

        AgentMessageResponseDTO dto = new StudioAgentPayloadMapper(new ObjectMapper()).toMessage(entity, 1L);

        assertEquals(12340, dto.tokenInput());
        assertEquals(812, dto.tokenOutput());
        assertEquals(9120, dto.cacheReadTokens());
        assertNull(dto.cacheCreationTokens());
        assertEquals(40, dto.reasoningTokens());
        assertEquals(1L, dto.creditsCharged());
    }
}
