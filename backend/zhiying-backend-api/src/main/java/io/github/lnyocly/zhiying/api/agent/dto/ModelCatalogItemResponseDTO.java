package io.github.lnyocly.zhiying.api.agent.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;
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
        Boolean credentialReady,
        /** 该模型 enabled 路由覆盖的不同启用渠道数（渠道=ai_provider_instance 行，要求实例 enabled）。 */
        Integer channelCount,
        /** 主 provider_instance.display_name（人类可读渠道/平台名）。 */
        String providerDisplayName,
        /** models.dev logo 标识，来自 catalog metadata.providerBrandId（admin 维护）；缺省前端回退通用图标。 */
        String providerBrandId,
        /** 每百万 token 定价，来自 catalog metadata.pricing；BYOK 常驻条目不下发。 */
        TokenPricing pricingPerMillionTokens,
        /** 运营标签，来自 catalog metadata.opsTags（admin 维护）；无则不下发。 */
        List<OpsTag> opsTags
) {
    /** 每百万 token 定价：input/output 至少一值才下发；unit 为币种标识（credit=积分）。 */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record TokenPricing(Double input, Double output, String unit) {
    }

    /** 运营标签：kind 机器可读类别（如 official/special-price/multiplier），label 展示文案，value 可选附加值。 */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record OpsTag(String kind, String label, String value) {
    }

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
                supportsVision, supportsTools, enabled, metadata, null, null, null, null,
                null, null, null, null, null);
    }
}
