package io.github.lnyocly.zhiying.api.music.dto;

import java.time.Instant;

/** BGM 生成任务状态（轮询用）。 */
public record MusicTaskResponseDTO(
        String taskId,
        String projectId,
        String status,
        String errorCode,
        String errorMessage,
        String resultAudioUri,
        String assetId,
        Instant createdAt,
        Instant updatedAt
) {
}
