package io.github.lnyocly.zhiying.api.library.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * 上传握手 complete：幂等置 ready 并持久化客户端提取的媒体元数据。
 * metadata 各字段均可空（非媒体类型或提取失败时省略）。
 */
public record CompleteUploadRequestDTO(
        @NotBlank @Pattern(regexp = "[0-9a-f]{64}", message = "contentHash 必须是 64 位小写 sha256 hex")
        String contentHash,
        String kind,
        String fileName,
        MediaMetadata metadata
) {
    public record MediaMetadata(
            @PositiveOrZero Double durationSeconds,
            @PositiveOrZero Integer widthPx,
            @PositiveOrZero Integer heightPx
    ) {
    }
}
