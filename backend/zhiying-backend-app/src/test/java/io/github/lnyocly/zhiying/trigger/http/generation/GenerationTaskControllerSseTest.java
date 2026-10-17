package io.github.lnyocly.zhiying.trigger.http.generation;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.GenerationEventStream;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.Delayed;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * SSE 端点语义钉死：终态任务直接发快照关流（断线重连不再挂订阅）；
 * 非终态任务发快照 + 挂订阅 + 30s 心跳注释 + X-Accel-Buffering: no。
 */
class GenerationTaskControllerSseTest {

    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private final RecordingScheduler scheduler = new RecordingScheduler();

    /** 终态快照：立即交付并 complete，不排心跳；响应头带代理缓冲关闭指令。 */
    @Test
    void terminalSnapshotClosesStreamImmediately() throws Exception {
        StubCase service = new StubCase(snapshot("gen_t1", "succeeded"), true, () -> { });
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller(service)).build();

        MvcResult result = mvc.perform(get("/api/v1/generation-tasks/gen_t1/events")).andReturn();
        if (result.getRequest().isAsyncStarted()) {
            result = mvc.perform(asyncDispatch(result)).andReturn();
        }

        assertEquals(200, result.getResponse().getStatus());
        assertEquals("no", result.getResponse().getHeader("X-Accel-Buffering"));
        assertEquals("no-cache", result.getResponse().getHeader("Cache-Control"));
        String body = result.getResponse().getContentAsString();
        assertTrue(body.contains("\"status\":\"succeeded\""), body);
        assertTrue(body.contains("\"taskId\":\"gen_t1\""), body);
        assertNull(service.listener); // 终态不挂订阅
        assertNull(scheduler.task);   // 终态不排心跳
    }

    /** 非终态：快照先发、挂订阅、30s 心跳；订阅载荷与心跳注释都落到响应流。 */
    @Test
    void nonTerminalStreamsSnapshotSubscribesAndHeartbeats() throws Exception {
        StubCase service = new StubCase(snapshot("gen_n1", "queued"), false, () -> { });
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller(service)).build();

        MvcResult result = mvc.perform(get("/api/v1/generation-tasks/gen_n1/events"))
                .andExpect(header().string("X-Accel-Buffering", "no"))
                .andReturn();

        String body = result.getResponse().getContentAsString();
        assertTrue(body.contains("\"status\":\"queued\""), body);
        assertNotNull(service.listener); // 订阅已挂
        assertNotNull(scheduler.task);
        assertEquals(30, scheduler.initialDelaySeconds);
        assertEquals(30, scheduler.periodSeconds);

        // 增量事件：bus 载荷原样中继到流
        service.listener.accept("{\"status\":\"running\"}");
        assertTrue(result.getResponse().getContentAsString().contains("\"status\":\"running\""));

        // 心跳触发：注释帧写入（不携带数据语义，仅防代理空闲断连）
        scheduler.task.run();
        assertTrue(result.getResponse().getContentAsString().contains(":hb"),
                result.getResponse().getContentAsString());
    }

    private GenerationTaskController controller(StubCase service) {
        return new GenerationTaskController(service, scheduler, json);
    }

    private GenerationTaskResponseDTO snapshot(String taskId, String status) {
        Instant now = Instant.now();
        return new GenerationTaskResponseDTO("generation-task.v1", taskId, "project-1", "shot-1",
                "agnes-video-2.5-flash", status, 1, null, List.of(), null, now, now,
                "succeeded".equals(status) ? now : null, 0, "agent", "ses_1:w_1", "user-1");
    }

    /** 最小桩：只实现 streamEvents，其余契约方法本测试不触达。 */
    private static final class StubCase implements IGenerationTaskCase {
        private final GenerationTaskResponseDTO snapshot;
        private final boolean terminal;
        private final AutoCloseable liveUpdates;
        private Consumer<String> listener;

        StubCase(GenerationTaskResponseDTO snapshot, boolean terminal, AutoCloseable liveUpdates) {
            this.snapshot = snapshot;
            this.terminal = terminal;
            this.liveUpdates = liveUpdates;
        }

        public GenerationEventStream streamEvents(String taskId, Consumer<String> listener) {
            // 对齐真实实现：终态任务不消费 listener（liveUpdates=null，订阅不发生）
            if (!terminal) this.listener = listener;
            return new GenerationEventStream(snapshot, terminal, liveUpdates);
        }

        public GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey) {
            throw new UnsupportedOperationException();
        }

        public GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey,
                                                String ownerUserId) {
            throw new UnsupportedOperationException();
        }

        public GenerationTaskResponseDTO createFromAgentIntent(String projectId, String modelId,
                                                             String prompt, String aspectRatio,
                                                             String intentKey) {
            throw new UnsupportedOperationException();
        }

        public GenerationTaskResponseDTO get(String taskId) {
            throw new UnsupportedOperationException();
        }

        public io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskAdminPageResponseDTO listAdmin(
                String projectId, String status, String origin, int limit, int offset) {
            throw new UnsupportedOperationException();
        }

        public List<GenerationTaskResponseDTO> listByIntentNeedle(String projectId, String needle, int limit) {
            throw new UnsupportedOperationException();
        }

        public List<GenerationTaskResponseDTO> listEpisodeShots(String projectId, int limit) {
            throw new UnsupportedOperationException();
        }

        public void cancel(String taskId) {
            throw new UnsupportedOperationException();
        }

        public void cancelAsAdmin(String taskId) {
            throw new UnsupportedOperationException();
        }

        public List<GenerationTaskResponseDTO> listDeadLetters(int limit) {
            throw new UnsupportedOperationException();
        }

        public io.github.lnyocly.zhiying.cases.generation.GenerationCreation replayAsAdmin(String taskId) {
            throw new UnsupportedOperationException();
        }
    }

    /** 捕获 heartbeat 任务而不真跑定时的调度器。 */
    private static final class RecordingScheduler extends ScheduledThreadPoolExecutor {
        Runnable task;
        long initialDelaySeconds;
        long periodSeconds;

        RecordingScheduler() {
            super(0);
        }

        @Override
        public ScheduledFuture<?> scheduleAtFixedRate(Runnable command, long initialDelay,
                                                      long period, TimeUnit unit) {
            this.task = command;
            this.initialDelaySeconds = unit.toSeconds(initialDelay);
            this.periodSeconds = unit.toSeconds(period);
            return new DoneFuture();
        }

        private static final class DoneFuture implements ScheduledFuture<Object> {
            public long getDelay(TimeUnit unit) { return 0; }
            public int compareTo(Delayed other) { return 0; }
            public boolean cancel(boolean mayInterrupt) { return true; }
            public boolean isCancelled() { return false; }
            public boolean isDone() { return true; }
            public Object get() { return null; }
            public Object get(long timeout, TimeUnit unit) { return null; }
        }
    }
}
