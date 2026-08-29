package io.github.lnyocly.zhiying.api.film.dto;

import java.time.Instant;

/** 成片合成任务状态（轮询用）。 */
public record FilmCompileStatusResponseDTO(
        String taskId,
        String projectId,
        String status,
        String errorCode,
        String errorMessage,
        String resultVideoUri,
        /** 成片项目资产 id（经资产投递链取下载 URL；未登记为 null） */
        String resultAssetId,
        Instant createdAt,
        Instant updatedAt
) {
}
