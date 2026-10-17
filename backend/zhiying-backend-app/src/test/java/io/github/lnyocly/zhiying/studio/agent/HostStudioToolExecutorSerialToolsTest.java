package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SerialTaskPort;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** P2 season tools: fan-out delegation and status passthrough. */
class HostStudioToolExecutorSerialToolsTest {

    private static final String FAN_OUT_ARGS = "{\"episodes\":[{\"index\":1,\"title\":\"第一集\"},{\"index\":2}]}";

    @AfterEach
    void cleanup() {
        AgentTurnContext.clear();
        io.github.lnyocly.zhiying.infrastructure.agent.runtime.StudioHarnessRuntime.clear();
    }

    private static void turn() {
        AgentTurnContext.set(new AgentTurnContext("u1", "proj_1", "ses1", Map.of()));
    }

    @Test
    void fanOutDelegatesToTheSeasonPort() throws Exception {
        SerialTaskPort port = mock(SerialTaskPort.class);
        when(port.fanOutEpisodes(eq("proj_1"), anyList(), any())).thenReturn(Map.of(
                "episodeCount", 2, "doneCount", 0, "currentIndex", 1));
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper(), port);
        turn();

        String out = executor.execute(AgentToolCall.builder()
                .name("serial_fan_out").arguments(FAN_OUT_ARGS).build());

        assertTrue(out.contains("\"ok\":true"), out);
        assertTrue(out.contains("\"currentIndex\":1"), out);
        verify(port).fanOutEpisodes(eq("proj_1"), anyList(), any());
    }

    @Test
    void fanOutRejectsEmptyEpisodes() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper(), mock(SerialTaskPort.class));
        turn();

        String out = executor.execute(AgentToolCall.builder()
                .name("serial_fan_out").arguments("{\"episodes\":[]}").build());

        assertTrue(out.contains("\"ok\":false"), out);
        assertTrue(out.contains("episodes array is required"), out);
    }

    @Test
    void statusReturnsSeasonProgress() throws Exception {
        SerialTaskPort port = mock(SerialTaskPort.class);
        when(port.seasonProgress("proj_1")).thenReturn(Map.of("episodeCount", 3, "doneCount", 1));
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper(), port);
        turn();

        String out = executor.execute(AgentToolCall.builder().name("serial_status").arguments("{}").build());

        assertTrue(out.contains("\"episodeCount\":3"), out);
        verify(port).seasonProgress("proj_1");
    }

    @Test
    void seasonToolsDegradeWithoutPort() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        turn();

        String fanOut = executor.execute(AgentToolCall.builder()
                .name("serial_fan_out").arguments(FAN_OUT_ARGS).build());
        String status = executor.execute(AgentToolCall.builder().name("serial_status").arguments("{}").build());

        assertTrue(fanOut.contains("not available"), fanOut);
        assertTrue(status.contains("not available"), status);
    }
}
