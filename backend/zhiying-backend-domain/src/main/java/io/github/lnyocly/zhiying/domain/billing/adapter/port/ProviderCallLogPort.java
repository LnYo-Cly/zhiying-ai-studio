package io.github.lnyocly.zhiying.domain.billing.adapter.port;

/**
 * 供应商调用日志端口：每次模型调用记录选取的渠道、结果、耗时与凭据归属。
 * owner: "platform" | "user:<userId>"（BYOK 用户密钥——billing 归属审计）。
 * 写入失败不阻断业务（日志是观测，不是交易）。
 */
public interface ProviderCallLogPort {
    void recordSuccess(String modelId, String modality, String operation,
                       String providerInstanceId, String channelName,
                       String credentialId, String owner, long durationMs, String requestId);

    void recordFailure(String modelId, String modality, String operation,
                       String providerInstanceId, String channelName,
                       String credentialId, String owner, String errorCode, String errorMessage,
                       long durationMs, String requestId);
}
