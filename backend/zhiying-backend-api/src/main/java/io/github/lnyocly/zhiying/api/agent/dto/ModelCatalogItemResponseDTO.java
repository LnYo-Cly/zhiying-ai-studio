package io.github.lnyocly.zhiying.api.agent.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.Map;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ModelCatalogItemResponseDTO(
        String id,
        String modality,
        String providerId,
        String protocol,
        String displayName,
        Integer contextWindowTokens,
        boolean supportsVision,
        boolean supportsTools,
        boolean enabled,
        Map<String, Object> metadata,
        Integer creditCost,
        String minModelTier,
        Map<String, Object> composerCapabilities,
        /**
         * BYOK 常驻条目的凭据就绪派生：false=凭据缺失/停用 → 选择面禁用 + 提交硬拒绝；
         * 仅 user 域（catalogScope=user）条目下发该字段，官方域条目不出现（null 省略）。
         */
        Boolean credentialReady
) {
    public ModelCatalogItemResponseDTO(
            String id,
            String modality,
            String providerId,
            String protocol,
            String displayName,
            Integer contextWindowTokens,
            boolean supportsVision,
            boolean supportsTools,
            boolean enabled,
            Map<String, Object> metadata
    ) {
        this(id, modality, providerId, protocol, displayName, contextWindowTokens,
                supportsVision, supportsTools, enabled, metadata, null, null, null, null);
    }
}
