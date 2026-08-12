package io.github.lnyocly.zhiying.api.library.dto;

public record StorageUploadRequestDTO(
        String base64,
        String contentType,
        String kind,
        String projectId
) {
}
