package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.StudioLlmProperties;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.StudioReactAgentGateway;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * A catalog row being `enabled` says nothing about whether the ReAct runtime can drive it.
 * Without this guard, opening a session on e.g. seedance-2.0 (provider_native, enabled=true)
 * succeeds and then every turn degrades into the dial-tone fallback.
 */
class ModelRoutingGuardTest {

    private StudioReactAgentGateway gateway(StudioLlmProperties props) {
        // ProviderCaseImpl is null: the gateway falls through to yml-based config for tests.
        return new StudioReactAgentGateway(null, props, null, new ObjectMapper());
    }

    private StudioLlmProperties keyedProps() {
        StudioLlmProperties props = new StudioLlmProperties();
        props.getMinimax().setApiKey("mm-key");
        props.getGlm().setApiKey("glm-key");
        return props;
    }

    @Test
    void acceptsKeyedAnthropicMessagesProvider() {
        assertNull(gateway(keyedProps()).unsupportedReason("minimax", "anthropic_messages"));
        assertNull(gateway(keyedProps()).unsupportedReason("glm", "anthropic_messages"));
    }

    @Test
    void refusesProviderNativeCatalogRows() {
        // seedance-2.0 ships enabled=true in V7; it must not be openable as an agent session.
        String reason = gateway(keyedProps()).unsupportedReason("chatfire", "provider_native");
        assertNotNull(reason);
        assertTrue(reason.contains("provider_native"), reason);
    }

    @Test
    void refusesProtocolsWithoutARuntime() {
        assertNotNull(gateway(keyedProps()).unsupportedReason("openai", "openai_responses"));
        assertNotNull(gateway(keyedProps()).unsupportedReason("minimax", "not_a_protocol"));
        assertNotNull(gateway(keyedProps()).unsupportedReason("minimax", null));
    }

    @Test
    void refusesConfiguredProtocolWithoutKey() {
        // openai_chat_completions has a builder branch, but no key means it cannot run.
        String reason = gateway(keyedProps()).unsupportedReason("openai", "openai_chat_completions");
        assertNotNull(reason);
        assertTrue(reason.contains("openai"), reason);

        StudioLlmProperties withOpenai = keyedProps();
        withOpenai.getOpenai().setApiKey("oa-key");
        assertNull(gateway(withOpenai).unsupportedReason("openai", "openai_chat_completions"));
    }

    @Test
    void refusesUnknownProvider() {
        assertNotNull(gateway(keyedProps()).unsupportedReason("someone-else", "anthropic_messages"));
    }

    @Test
    void strictParseDoesNotGuessTheDefaultTransport() {
        assertNull(ModelProtocol.fromWireOrNull("nonsense"));
        // The lenient variant stays lenient for display paths.
        assertEquals(ModelProtocol.ANTHROPIC_MESSAGES, ModelProtocol.fromWire("nonsense"));
        assertFalse(ModelProtocol.PROVIDER_NATIVE.hasAgentGateway());
        assertTrue(ModelProtocol.ANTHROPIC_MESSAGES.hasAgentGateway());
    }
}
