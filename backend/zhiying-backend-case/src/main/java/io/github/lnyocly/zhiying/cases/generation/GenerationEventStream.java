package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;

/**
 * SSE 事件流的快照 + 后续订阅句柄。snapshot 始终先发（断线重连语义）；
 * terminal 时 liveUpdates 为 null——调用方发完快照直接关流。
 */
public record GenerationEventStream(
        GenerationTaskResponseDTO snapshot,
        boolean terminal,
        AutoCloseable liveUpdates
) {
}
