package io.github.lnyocly.zhiying.generation.api;

import java.util.List;

public record ImageGenerationResponse(
        List<ImageItem> images,
        String model,
        String prompt
) {
    public record ImageItem(String url) {
    }
}
