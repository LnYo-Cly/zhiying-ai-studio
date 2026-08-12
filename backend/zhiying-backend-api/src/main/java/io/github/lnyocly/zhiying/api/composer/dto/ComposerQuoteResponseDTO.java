package io.github.lnyocly.zhiying.api.composer.dto;

import java.time.Instant;
import java.util.List;

public record ComposerQuoteResponseDTO(
        String quoteId,
        String modelId,
        String modality,
        String operation,
        int estimatedCredits,
        int balance,
        Instant expiresAt,
        List<String> warnings
) {
}
