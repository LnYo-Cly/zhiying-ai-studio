package io.github.lnyocly.zhiying.api.billing.dto;

/** Admin 创建/更新模型路由（多渠道调度配置）。 */
public record SaveModelRouteRequestDTO(
        String providerInstanceId,
        String credentialId,
        String modality,
        String operation,
        Integer priority,
        Integer weight,
        Boolean enabled
) {
}
