package io.github.lnyocly.zhiying.api.billing.dto;

import java.util.Map;

/**
 * GET /api/v1/me/entitlements 响应（契约 entitlements-v1）：resolver 已把
 * 已知旗标补齐布尔值，plan jsonb 中的未知键原样透传；缺键恒为 false。
 */
public record EntitlementsResponseDTO(Map<String, Boolean> entitlements) {
}
