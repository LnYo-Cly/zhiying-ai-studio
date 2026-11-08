package io.github.lnyocly.zhiying.domain.generation.model;

import java.util.Map;

/**
 * 适配器边界（submit/poll）抛出的 provider 失败：归因类别 + 机器可读 code +
 * 是否可安全重试 + 原始错误（cause）+ 边界处可得的非密 provider 上下文。
 *
 * <p>ai4j 传输/错误类型只在 infrastructure 翻译成本异常的中立字段，domain 不认识 SDK。
 * retryable 只回答同一操作能否安全再试一次：submit 只有在 provider 明确拒绝（如 429）
 * 或域名解析失败、请求从未离开本机时才为 true；传输/5xx/超时导致结果未知时一律 false
 * （当前适配器没有经过验证的 provider 幂等边界），未知结果以 provider_outcome_unknown 表达。
 */
public class GenerationProviderException extends RuntimeException {

    private final GenerationFailureCategory category;
    private final String code;
    private final boolean retryable;
    private final Map<String, Object> providerContext;

    public GenerationProviderException(
            GenerationFailureCategory category,
            String code,
            boolean retryable,
            String message,
            Map<String, Object> providerContext,
            Throwable cause
    ) {
        super(message, cause);
        this.category = category;
        this.code = code;
        this.retryable = retryable;
        this.providerContext = providerContext == null ? Map.of() : Map.copyOf(providerContext);
    }

    public GenerationFailureCategory category() {
        return category;
    }

    public String code() {
        return code;
    }

    public boolean retryable() {
        return retryable;
    }

    /** 边界处可得的非密 provider 事实（HTTP 状态、异常类型名），供日志与死信回执。 */
    public Map<String, Object> providerContext() {
        return providerContext;
    }
}
