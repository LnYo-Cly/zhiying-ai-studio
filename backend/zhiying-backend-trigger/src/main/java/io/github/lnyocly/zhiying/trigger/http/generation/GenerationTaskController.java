package io.github.lnyocly.zhiying.trigger.http.generation;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.generation.GenerationEventStream;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.api.generation.dto.*;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.net.URI;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

@RestController
@RequestMapping("/api/v1/generation-tasks")
public class GenerationTaskController {

    private static final Logger log = LoggerFactory.getLogger(GenerationTaskController.class);

    /** 心跳周期与 SSE 总时长上限：心跳防代理断连，上限对齐 worker max-age。 */
    private static final long HEARTBEAT_SECONDS = 30;
    private static final long EMITTER_TIMEOUT_MS = TimeUnit.MINUTES.toMillis(35);

    private final IGenerationTaskCase service;
    private final ScheduledExecutorService generationEventScheduler;
    private final ObjectMapper objectMapper;

    public GenerationTaskController(IGenerationTaskCase service,
                                    ScheduledExecutorService generationEventScheduler,
                                    ObjectMapper objectMapper) {
        this.service = service;
        this.generationEventScheduler = generationEventScheduler;
        this.objectMapper = objectMapper;
    }

    @PostMapping
    public ResponseEntity<GenerationTaskResponseDTO> create(
            @Valid @RequestBody GenerationRequestDTO request,
            @RequestHeader(value = "Idempotency-Key", required = false) String headerKey
    ) {
        GenerationTaskResponseDTO response = service.create(request, headerKey);
        return ResponseEntity.accepted()
                .location(URI.create("/api/v1/generation-tasks/" + response.taskId()))
                .body(response);
    }

    @GetMapping("/{taskId}")
    public GenerationTaskResponseDTO get(@PathVariable String taskId) {
        return service.get(taskId);
    }

    /** 幂等取消（仅任务属主）：终态行不受影响；非终态行置 cancelled 并广播终态快照。 */
    @PostMapping("/{taskId}/cancel")
    public ResponseEntity<Void> cancel(@PathVariable String taskId) {
        service.cancel(taskId);
        return ResponseEntity.accepted().build();
    }

    /**
     * 进度事件流：先查终态——已完成直接发快照关流（断线重连语义）；
     * 否则发当前快照后挂事件订阅，30s 心跳注释防代理断连。
     */
    @GetMapping(value = "/{taskId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public ResponseEntity<SseEmitter> events(@PathVariable String taskId) {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
        GenerationEventStream stream = service.streamEvents(taskId,
                payload -> send(emitter, "task", payload));

        try {
            send(emitter, "task", objectMapper.writeValueAsString(stream.snapshot()));
        } catch (Exception exception) {
            throw new IllegalStateException("无法序列化生成任务快照", exception);
        }

        ScheduledFuture<?> heartbeat = null;
        if (stream.terminal()) {
            emitter.complete();
        } else {
            heartbeat = generationEventScheduler.scheduleAtFixedRate(
                    () -> sendHeartbeat(emitter),
                    HEARTBEAT_SECONDS, HEARTBEAT_SECONDS, TimeUnit.SECONDS);
            ScheduledFuture<?> hb = heartbeat;
            Runnable cleanup = () -> {
                hb.cancel(false);
                closeQuietly(stream.liveUpdates());
            };
            emitter.onCompletion(cleanup);
            emitter.onTimeout(cleanup);
            emitter.onError(error -> cleanup.run());
        }

        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-cache")
                .header("X-Accel-Buffering", "no")
                .body(emitter);
    }

    private void send(SseEmitter emitter, String name, Object data) {
        try {
            SseEmitter.SseEventBuilder event = SseEmitter.event();
            if (name != null) event.name(name);
            event.data(data, MediaType.APPLICATION_JSON);
            emitter.send(event);
        } catch (IOException | IllegalStateException closed) {
            emitter.complete();
        }
    }

    /** 注释行心跳：不触发客户端事件，只为防代理空闲断连。 */
    private void sendHeartbeat(SseEmitter emitter) {
        try {
            emitter.send(SseEmitter.event().comment("hb"));
        } catch (IOException | IllegalStateException closed) {
            emitter.complete();
        }
    }

    private void closeQuietly(AutoCloseable updates) {
        if (updates == null) return;
        try {
            updates.close();
        } catch (Exception exception) {
            log.debug("generation events: subscription close failed: {}", exception.toString());
        }
    }
}
