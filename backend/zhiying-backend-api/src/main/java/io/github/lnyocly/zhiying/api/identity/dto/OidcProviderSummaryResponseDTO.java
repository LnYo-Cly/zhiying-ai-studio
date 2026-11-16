package io.github.lnyocly.zhiying.api.identity.dto;

/**
 * 登录页可见的提供方摘要：只给 code 与 displayName，不暴露 issuer/client_id（§3.1）。
 */
public record OidcProviderSummaryResponseDTO(String code, String displayName) {
}
