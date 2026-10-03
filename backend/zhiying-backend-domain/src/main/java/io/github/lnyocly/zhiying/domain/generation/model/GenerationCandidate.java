package io.github.lnyocly.zhiying.domain.generation.model;

import java.util.Map;

public record GenerationCandidate(
        String candidateId,
        GenerationTaskStatus status,
        String videoUri,
        String thumbnailUri,
        String tailFrameUri,
        Long durationMs,
        String model,
        Map<String, Object> providerMetadata,
        /**
         * W4b 复用判定的产物身份:转存成功时的内容寻址对象哈希(SHA-256)。
         * 转存失败(保留 provider URL)与历史行没有该值——复用一律 miss。
         */
        String contentHash
) {
}
