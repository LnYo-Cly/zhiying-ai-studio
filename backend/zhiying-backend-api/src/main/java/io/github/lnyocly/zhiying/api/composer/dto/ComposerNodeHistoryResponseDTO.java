package io.github.lnyocly.zhiying.api.composer.dto;

import java.time.Instant;
import java.util.List;

/**
 * K4 节点级媒体版本历史：某节点历次成功生成的结果（时间倒序，最近 N 条）。
 * urls 是资产签名投递地址（同 AssetCaseImpl.deliveryUrl 形状），不返回存储内部 URI。
 */
public record ComposerNodeHistoryResponseDTO(String schemaVersion, List<Item> items) {

    public record Item(
            String submissionId,
            Instant createdAt,
            String modality,
            String model,
            String promptSummary,
            List<String> assetIds,
            List<String> urls
    ) {
    }
}
