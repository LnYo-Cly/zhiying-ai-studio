package io.github.lnyocly.zhiying.domain.film.model;

import java.time.Instant;

/** 成片合成任务：把一组已生成的镜头视频按镜序编译为一条 mp4。 */
public record FilmCompileTask(
        String taskId,
        String projectId,
        String userId,
        FilmCompileStatus status,
        String errorCode,
        String errorMessage,
        String resultVideoUri,
        /** 成片登记后的项目资产 id（投递链取下载 URL 用）；未登记为 null */
        String resultAssetId,
        Instant createdAt,
        Instant updatedAt
) {
}
