package io.github.lnyocly.zhiying.domain.generation.model;

import java.util.Map;

/**
 * 终态错误回执。W4c 起在 code/message/retryable 之外保留归因类别与适配器边界的
 * 非密上下文(HTTP 状态、异常类型名),让死信与用户回执能区分「参数被拒」「凭据/渠道
 * 问题」「平台/传输问题」与「重试耗尽」。历史行与无法归因的失败这两个字段为 null。
 */
public record GenerationError(
        String code,
        String message,
        boolean retryable,
        GenerationFailureCategory category,
        Map<String, Object> providerContext
) {

    /** 无归因旧路径(平台内失败等)的兼容构造。 */
    public GenerationError(String code, String message, boolean retryable) {
        this(code, message, retryable, null, null);
    }
}
