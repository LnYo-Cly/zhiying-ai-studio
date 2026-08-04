package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostAskUserToolExecutor;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HostAskUserToolTest {

    @Test
    void askUserToolPausesHostLikeAskUserQuestion() {
        HostAskUserToolExecutor executor = new HostAskUserToolExecutor(new ObjectMapper());
        AgentToolCall call = AgentToolCall.builder()
                .name("ask_user")
                .callId("call_1")
                .arguments("{\"question\":\"Use 9:16?\",\"choices\":[\"Yes\",\"No\"],\"reason\":\"aspect ratio\"}")
                .build();
        AgentRuntimePort.AgentUserInputRequiredException ex = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class, () -> executor.execute(call));
        assertEquals("Use 9:16?", ex.getQuestion());
        assertEquals("call_1", ex.getCallId());
        assertTrue(ex.getChoices().contains("Yes"));
        assertEquals("ai4j.ask_user.request", ex.getRequestEnvelope().get("type"));
    }
}
