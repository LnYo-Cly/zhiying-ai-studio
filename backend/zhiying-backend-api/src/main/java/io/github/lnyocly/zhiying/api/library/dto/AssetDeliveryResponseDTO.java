package io.github.lnyocly.zhiying.api.library.dto;

public record AssetDeliveryResponseDTO(
        byte[] content,
        String contentType,
        String originalFilename
) {
}
