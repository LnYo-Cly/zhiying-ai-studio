package io.github.lnyocly.zhiying.api.library.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;

public record InitiateUploadRequestDTO(
        @NotBlank @Pattern(regexp = "[0-9a-f]{64}", message = "contentHash 必须是 64 位小写 sha256 hex")
        String contentHash,
        String fileName,
        String contentType,
        @PositiveOrZero Long sizeBytes,
        String kind
) {
}
