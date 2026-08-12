package io.github.lnyocly.zhiying.api.library.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record StorageUploadResponseDTO(boolean ok, String url, String error) {
}
