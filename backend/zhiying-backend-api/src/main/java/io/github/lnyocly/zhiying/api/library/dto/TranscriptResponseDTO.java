package io.github.lnyocly.zhiying.api.library.dto;

import java.time.Instant;
import java.util.List;

/** 资产转写响应（契约 transcription-v1 §1，schema transcript.v1）。 */
public record TranscriptResponseDTO(
        String schemaVersion,
        String assetId,
        String model,
        String language,
        double duration,
        List<TranscriptSegmentDTO> segments,
        Instant createdAt,
        Instant updatedAt
) {
}
