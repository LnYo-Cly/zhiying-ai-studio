package io.github.lnyocly.zhiying.api.generation.dto;

import java.util.Map;

/**
 * 终态失败回执。{@code category} 与 {@code providerContext} 是 W4c 归因字段:
 * 类别取 USER_INPUT/ADAPTER/PLATFORM/QUOTA,上下文只含非密 provider 事实
 * (HTTP 状态、异常类型名);历史行与无归因失败为 null。
 */
public record GenerationErrorDTO(
        String code,
        String message,
        boolean retryable,
        String category,
        Map<String, Object> providerContext
) {
}
