package io.github.lnyocly.zhiying.domain.generation.model;

/**
 * 生成失败归因类别（用户输入 / 适配器 / 平台 / 配额）。由适配器边界判定，
 * 供后续有界重试、死信查询与用户回执消费。
 */
public enum GenerationFailureCategory {
    USER_INPUT,
    ADAPTER,
    PLATFORM,
    QUOTA
}
