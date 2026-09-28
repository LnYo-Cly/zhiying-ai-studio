package io.github.lnyocly.zhiying.domain.billing.model;

/**
 * plan→feature 门旗标（契约 entitlements-v1）：billing_subscription_plan.entitlements
 * jsonb 列的键集合。jsonb 缺键或值非 true = 未开放；只有显式 true 才放行。
 */
public enum EntitlementFlag {
    /** BYOK 自有凭据管理面（/api/v1/me/provider-credentials 写端点）与 provider 决议消费面（overlay 装配 + 覆盖集判据）。 */
    BYOK_ENABLED("byok_enabled", "自有密钥（BYOK）"),
    /** 资产语音转写触发面（POST /api/v1/assets/{assetId}/transcription）。 */
    TRANSCRIPTION_ENABLED("transcription_enabled", "语音转写"),
    /** 3D-BOX 导演台入口与场景操作 agent 请求。 */
    DIRECTOR_BOX_ENABLED("director_box_enabled", "3D-BOX 导演台");

    private final String key;
    private final String label;

    EntitlementFlag(String key, String label) {
        this.key = key;
        this.label = label;
    }

    /** jsonb / DTO / 前端共用的稳定旗标键。 */
    public String key() {
        return key;
    }

    /** entitlement_denied 拒绝文案中的中文功能名。 */
    public String label() {
        return label;
    }
}
