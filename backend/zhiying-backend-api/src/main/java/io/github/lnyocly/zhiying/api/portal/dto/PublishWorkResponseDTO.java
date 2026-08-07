package io.github.lnyocly.zhiying.api.portal.dto;

public record PublishWorkResponseDTO(
        String publicationId,
        String status,
        String workId,
        ErrorResponseDTO error
) {
    public record ErrorResponseDTO(String code, String message) {
    }
}
