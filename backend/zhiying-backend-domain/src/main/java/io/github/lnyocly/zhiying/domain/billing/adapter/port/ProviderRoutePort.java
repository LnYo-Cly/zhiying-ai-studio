package io.github.lnyocly.zhiying.domain.billing.adapter.port;

import java.util.List;
import java.util.Map;

/** Admin 管理模型路由（多渠道调度配置）。实现位于 infrastructure。 */
public interface ProviderRoutePort {
    List<Map<String, Object>> listRoutes(String modelId);
    String saveRoute(String modelId, String providerInstanceId, String credentialId,
                     String modality, String operation, int priority, int weight, boolean enabled);
    boolean deleteRoute(String modelId, String routeId);
}
