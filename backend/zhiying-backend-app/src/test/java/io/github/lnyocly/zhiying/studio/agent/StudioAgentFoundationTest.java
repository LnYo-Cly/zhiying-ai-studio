package io.github.lnyocly.zhiying.studio.agent;

import io.github.lnyocly.zhiying.infrastructure.agent.llm.StudioLlmProperties;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StudioAgentFoundationTest {

    @Test
    void llmPropertiesBindShape() {
        StudioLlmProperties props = new StudioLlmProperties();
        props.getMinimax().setApiKey("x");
        props.getGlm().setBaseUrl("https://example.com/anthropic");
        assertEquals("x", props.getMinimax().getApiKey());
        assertTrue(props.getGlm().getBaseUrl().contains("anthropic"));
    }
}
