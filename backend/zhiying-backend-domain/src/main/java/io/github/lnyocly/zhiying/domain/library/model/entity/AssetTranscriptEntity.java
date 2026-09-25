package io.github.lnyocly.zhiying.domain.library.model.entity;

import java.time.Instant;
import java.util.List;

/**
 * 资产转写（asset_transcript 表，一资产一份，重复转写整份覆盖）。
 * model 记录生成所用模型，便于供应商漂移后追溯。
 */
public record AssetTranscriptEntity(
        String assetId,
        String model,
        String language,
        double duration,
        List<TranscriptSegment> segments,
        Instant createdAt,
        Instant updatedAt
) {
}
