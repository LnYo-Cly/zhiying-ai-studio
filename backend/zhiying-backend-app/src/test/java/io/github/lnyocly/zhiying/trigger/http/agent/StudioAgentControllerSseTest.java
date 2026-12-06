package io.github.lnyocly.zhiying.trigger.http.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentRunResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.AgentRunEventBus;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.composer.IComposerGenerationCase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;

/**
 * Agent SSE 端点回归：
 * - Last-Event-ID 已覆盖终态事件时必须立刻结束，不得 5 分钟心跳挂死；
 * - 终态未覆盖部分重放完尾部后立刻结束；
 * - 进程重启后的未知终态 run 走合成历史，且不得在事件总线中留下幽灵通道。
 */
class StudioAgentControllerSseTest {

    private final IStudioAgentCase studioAgentService = mock(IStudioAgentCase.class);
    private final IComposerGenerationCase composerService = mock(IComposerGenerationCase.class);
    private final AgentRunEventBus bus = new AgentRunEventBus();
    private final StudioAgentController controller =
            new StudioAgentController(studioAgentService, composerService, bus);

    @AfterEach
    void tearDown() {
        controller.shutdownStreamWorkers();
    }

    @Test
    void reconnectAtTerminalEventCompletesImmediatelyWithoutPingHang() throws Exception {
        bus.publish("run_done", "run.started", Map.of());
        bus.publish("run_done", "run.succeeded", Map.of());
        when(studioAgentService.getRunEventBundle("run_done"))
                .thenReturn(Map.of("run", run("run_done", "succeeded")));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).build();
        MvcResult started = mvc.perform(get("/api/v1/studio/agent/runs/run_done/events")
                        .header("Last-Event-ID", "2"))
                .andExpect(request().asyncStarted())
                .andReturn();
        // 必须在极短时间内完成，不得进入 PING_INTERVAL_SECONDS 阻塞循环
        started.getAsyncResult(2_000);
        MvcResult completed = mvc.perform(asyncDispatch(started)).andReturn();

        assertEquals(200, completed.getResponse().getStatus());
        String body = completed.getResponse().getContentAsString();
        assertFalse(body.contains("\"type\":\"ping\""), body);
    }

    @Test
    void reconnectBeforeTerminalEventReplaysTailAndCompletes() throws Exception {
        bus.publish("run_tail", "run.started", Map.of());
        bus.publish("run_tail", "assistant.delta", Map.of("text", "ok"));
        bus.publish("run_tail", "run.succeeded", Map.of());
        when(studioAgentService.getRunEventBundle("run_tail"))
                .thenReturn(Map.of("run", run("run_tail", "succeeded")));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).build();
        MvcResult started = mvc.perform(get("/api/v1/studio/agent/runs/run_tail/events")
                        .header("Last-Event-ID", "1"))
                .andExpect(request().asyncStarted())
                .andReturn();
        started.getAsyncResult(2_000);
        MvcResult completed = mvc.perform(asyncDispatch(started)).andReturn();

        assertEquals(200, completed.getResponse().getStatus());
        String body = completed.getResponse().getContentAsString();
        assertFalse(body.contains("\"type\":\"run.started\""), body);
        assertTrue(body.contains("\"type\":\"assistant.delta\""), body);
        assertTrue(body.contains("\"type\":\"run.succeeded\""), body);
    }

    @Test
    void preBusTerminalRunStreamsSyntheticHistoryWithoutAllocatingBusChannel() throws Exception {
        when(studioAgentService.getRunEventBundle("run_old"))
                .thenReturn(Map.of("run", run("run_old", "succeeded")));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller).build();
        MvcResult started = mvc.perform(get("/api/v1/studio/agent/runs/run_old/events"))
                .andExpect(request().asyncStarted())
                .andReturn();
        started.getAsyncResult(2_000);
        MvcResult completed = mvc.perform(asyncDispatch(started)).andReturn();

        assertEquals(200, completed.getResponse().getStatus());
        String body = completed.getResponse().getContentAsString();
        assertTrue(body.contains("\"type\":\"run.started\""), body);
        assertTrue(body.contains("\"type\":\"run.succeeded\""), body);
        assertFalse(bus.isKnown("run_old"), "合成历史回放不得污染事件总线通道表");
    }

    private static AgentRunResponseDTO run(String id, String status) {
        Instant now = Instant.now();
        return new AgentRunResponseDTO(id, "ses_1", status, "user", null, null, now, now);
    }
}
