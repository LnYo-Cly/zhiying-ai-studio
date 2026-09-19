package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderCallLogDao;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogPort;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 供应商调用日志：记录每次模型调用选取了哪个渠道、结果如何、耗时。
 *
 * <p>写入失败不阻断业务调用（日志是观测，不是交易的一部分）。
 */
@Component
@RequiredArgsConstructor
public class ProviderCallLogger implements ProviderCallLogPort {

    private static final Logger log = LoggerFactory.getLogger(ProviderCallLogger.class);

    private final IProviderCallLogDao callLogDao;

    @Override
    public void recordSuccess(String modelId, String modality, String operation,
                              String providerInstanceId, String channelName,
                              String credentialId, String owner, long durationMs, String requestId) {
        record(modelId, modality, operation, providerInstanceId, channelName, credentialId, owner,
                "success", null, null, durationMs, requestId);
    }

    @Override
    public void recordFailure(String modelId, String modality, String operation,
                              String providerInstanceId, String channelName,
                              String credentialId, String owner, String errorCode, String errorMessage,
                              long durationMs, String requestId) {
        record(modelId, modality, operation, providerInstanceId, channelName, credentialId, owner,
                "failure", errorCode, errorMessage, durationMs, requestId);
    }

    private void record(String modelId, String modality, String operation,
                        String providerInstanceId, String channelName, String credentialId,
                        String owner, String status, String errorCode, String errorMessage,
                        long durationMs, String requestId) {
        try {
            callLogDao.insert(modelId, modality, operation, providerInstanceId, channelName,
                    credentialId, owner, status, errorCode, truncate(errorMessage, 2000),
                    (int) Math.min(durationMs, Integer.MAX_VALUE), requestId);
        } catch (Exception exception) {
            log.warn("provider call log write failed (non-blocking): {}", exception.getMessage());
        }
        log.info("[provider-call] model={} channel={} ({}) owner={} status={} duration={}ms request={}",
                modelId, channelName, providerInstanceId, owner, status, durationMs, requestId);
    }

    private static String truncate(String value, int max) {
        if (value == null) return null;
        return value.length() <= max ? value : value.substring(0, max);
    }
}
