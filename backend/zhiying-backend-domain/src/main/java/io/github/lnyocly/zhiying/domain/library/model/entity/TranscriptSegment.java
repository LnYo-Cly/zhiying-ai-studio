package io.github.lnyocly.zhiying.domain.library.model.entity;

/**
 * 转写段（契约 transcription-v1 §1）：start/end 为源媒体内秒（含小数），speaker 可空透传。
 * id 取供应商返回 id，缺失时由适配器生成 seg_N。
 */
public record TranscriptSegment(
        String id,
        double start,
        double end,
        String text,
        String speaker
) {
}
