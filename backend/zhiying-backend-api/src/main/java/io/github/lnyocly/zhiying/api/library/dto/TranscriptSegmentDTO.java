package io.github.lnyocly.zhiying.api.library.dto;

/** 转写段（契约 transcription-v1 §1）：start/end 源媒体内秒；speaker 可空。 */
public record TranscriptSegmentDTO(
        String id,
        double start,
        double end,
        String text,
        String speaker
) {
}
