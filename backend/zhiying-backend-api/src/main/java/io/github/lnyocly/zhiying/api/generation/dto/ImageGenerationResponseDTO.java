package io.github.lnyocly.zhiying.api.generation.dto;

import java.util.List;

public record ImageGenerationResponseDTO(
        List<ImageItem> images,
        String model,
        String prompt
) {
    public record ImageItem(String url) {
    }
}
