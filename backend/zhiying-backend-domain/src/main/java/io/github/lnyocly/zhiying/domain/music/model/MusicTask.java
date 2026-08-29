package io.github.lnyocly.zhiying.domain.music.model;

import java.time.Instant;

/** BGM 生成任务（Suno 类异步渠道）：终态时 resultAudioUri/assetId 指向注册后的项目资产。 */
public record MusicTask(
        String taskId,
        String projectId,
        String userId,
        String providerTaskId,
        MusicTaskStatus status,
        String errorCode,
        String errorMessage,
        String resultAudioUri,
        String assetId,
        Instant createdAt,
        Instant updatedAt
) {
}
