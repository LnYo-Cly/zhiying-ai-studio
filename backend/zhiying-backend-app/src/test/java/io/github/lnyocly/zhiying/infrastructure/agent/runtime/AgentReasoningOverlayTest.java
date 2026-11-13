package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.AgentContext;
import io.github.lnyocly.ai4j.agent.compact.CompactPolicy;
import io.github.lnyocly.ai4j.agent.event.AgentEventPublisher;
import io.github.lnyocly.ai4j.agent.memory.InMemoryAgentMemory;
import io.github.lnyocly.ai4j.agent.session.InMemoryAgentSessionStore;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.model.ReasoningCapability;
import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AgentReasoningOverlayTest {

    private final ObjectMapper json = new ObjectMapper();

    @Test
    void offSendsNoReasoningParameters() {
        ReasoningCapability capability = capability(openAiLevels(0, "low", "medium", "high"));
        assertNull(AgentReasoningOverlay.resolve(capability, ThinkingLevel.OFF));
    }

    @Test
    void unsupportedCapabilitySendsNoReasoningParameters() {
        ReasoningCapability capability = capability("""
                {"reasoning":{"supported":false}}
                """);
        assertNull(capability);
        assertNull(AgentReasoningOverlay.resolve(capability, ThinkingLevel.HIGH));
    }

    @Test
    void highFallsDownToMediumWhenLevelsStopAtMedium() {
        ReasoningCapability capability = capability(openAiLevels(0, "low", "medium"));
        AgentReasoningOverlay.ReasoningSetting setting =
                AgentReasoningOverlay.resolve(capability, ThinkingLevel.HIGH);
        assertEquals(ThinkingLevel.MEDIUM, setting.level());
        assertEquals(ReasoningCapability.Dialect.OPENAI_REASONING_EFFORT, setting.dialect());
    }

    @Test
    void budgetThatDoesNotFitOutputFloorFallsDown() {
        ReasoningCapability capability = capability("""
                {"reasoning":{"supported":true,"levels":["low","medium","high"],
                "dialect":"anthropic_thinking",
                "budgetTokens":{"low":1024,"medium":4096,"high":16384},
                "maxOutputTokensFloor":8192}}
                """);
        AgentReasoningOverlay.ReasoningSetting setting =
                AgentReasoningOverlay.resolve(capability, ThinkingLevel.HIGH);
        assertEquals(ThinkingLevel.MEDIUM, setting.level());
        assertEquals(4096, setting.budgetTokens());
    }

    @Test
    void openAiContractSetsReasoningEffortOnly() {
        AgentReasoningOverlay.ReasoningSetting setting = AgentReasoningOverlay.resolve(
                capability(openAiLevels(0, "low", "medium", "high")), ThinkingLevel.LOW);
        AgentContext base = baseContext();
        AgentContext overlay = AgentReasoningOverlay.overlay(base, setting);

        assertEquals("low", overlay.getReasoning());
        assertNull(overlay.getExtraBody());
        assertSame(base.getMemory(), overlay.getMemory());
        assertSame(base.getEventPublisher(), overlay.getEventPublisher());
        assertSame(base.getModelClient(), overlay.getModelClient());
        assertEquals(1, overlay.getEventPublisher().getListeners().size());
    }

    @Test
    void anthropicContractSetsExplicitThinkingBodyOnly() {
        AgentReasoningOverlay.ReasoningSetting setting = AgentReasoningOverlay.resolve(
                capability("""
                        {"reasoning":{"supported":true,"levels":["low","medium","high"],
                        "dialect":"anthropic_thinking",
                        "budgetTokens":{"low":1024,"medium":4096,"high":16384},
                        "maxOutputTokensFloor":20480}}
                        """), ThinkingLevel.HIGH);
        AgentContext base = baseContext();
        AgentContext overlay = AgentReasoningOverlay.overlay(base, setting);

        assertNull(overlay.getReasoning());
        assertEquals(Map.of("type", "enabled", "budget_tokens", 16384),
                overlay.getExtraBody().get("thinking"));
        assertSame(base.getMemory(), overlay.getMemory());
    }

    @Test
    void openingNewSessionKeepsHostOwnedIdAndAppliesOverlay() {
        AgentContext base = baseContext();
        Agent agent = new Agent(null, base, InMemoryAgentMemory::new, new InMemoryAgentSessionStore());
        AgentRuntimePort.ChatRequest request = new AgentRuntimePort.ChatRequest(
                "ai4j_ses_1", "user_1", "ws_1", "ses_1", null,
                "provider_1", "model_1", "openai_chat_completions", "hi", null, List.of());
        AgentReasoningOverlay.ReasoningSetting setting = AgentReasoningOverlay.resolve(
                capability(openAiLevels(0, "low", "medium", "high")), ThinkingLevel.LOW);
        CompactPolicy compaction = snapshot -> null;

        var session = AgentReasoningOverlay.open(agent, new InMemoryAgentSessionStore(),
                request, false, setting, compaction);

        assertEquals("ai4j_ses_1", session.snapshot().getMetadata().getSessionId());
        assertEquals("low", session.getContext().getReasoning());
        assertEquals("user_1", session.getMetadata("userId"));
        // Y3-PR2：压缩策略随回合 overlay 注入（AgentContext.compactPolicy 是 ai4j 的调用点）。
        assertSame(compaction, session.getContext().getCompactPolicy());
    }

    @Test
    void outputBudgetUsesFloorForReasoningCapableModelsOnly() {
        assertEquals(1024, AgentReasoningOverlay.maxOutputTokens(null, json));
        assertEquals(1024, AgentReasoningOverlay.maxOutputTokens("{}", json));
        assertEquals(8192, AgentReasoningOverlay.maxOutputTokens(openAiLevels(0, "low"), json));
        assertEquals(20480, AgentReasoningOverlay.maxOutputTokens("""
                {"reasoning":{"supported":true,"levels":["low"],
                "dialect":"openai_reasoning_effort","maxOutputTokensFloor":20480}}
                """, json));
    }

    @Test
    void rejectionDetectorOnlyMatchesParameterErrors() {
        assertTrue(AgentReasoningOverlay.isReasoningParameterRejection(
                new IllegalStateException("HTTP 400: unknown parameter reasoning_effort")));
        assertTrue(AgentReasoningOverlay.isReasoningParameterRejection(
                new IllegalStateException("400 invalid thinking.budget_tokens")));
        assertFalse(AgentReasoningOverlay.isReasoningParameterRejection(
                new IllegalStateException("HTTP 500: upstream unavailable")));
        assertFalse(AgentReasoningOverlay.isReasoningParameterRejection(
                new IllegalStateException("HTTP 400: model not found")));
    }

    private AgentContext baseContext() {
        InMemoryAgentMemory memory = new InMemoryAgentMemory();
        AgentEventPublisher publisher = new AgentEventPublisher();
        publisher.addListener(event -> { });
        return AgentContext.builder()
                .memory(memory)
                .eventPublisher(publisher)
                .build();
    }

    private ReasoningCapability capability(String metadataJson) {
        return AgentReasoningOverlay.capability(metadataJson, json);
    }

    private static String openAiLevels(int floor, String... levels) {
        StringBuilder quoted = new StringBuilder();
        for (String level : levels) {
            if (!quoted.isEmpty()) quoted.append(',');
            quoted.append('"').append(level).append('"');
        }
        String floorField = floor > 0 ? ",\"maxOutputTokensFloor\":" + floor : "";
        return "{\"reasoning\":{\"supported\":true,\"levels\":[" + quoted
                + "],\"dialect\":\"openai_reasoning_effort\"" + floorField + "}}";
    }
}
