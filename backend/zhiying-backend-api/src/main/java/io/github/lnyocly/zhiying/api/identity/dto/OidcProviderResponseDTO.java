package io.github.lnyocly.zhiying.api.identity.dto;

/**
 * 管理端提供方读模型：`client_secret` 永不回显，只给"是否已配置"（照 ProviderResponseDTO 的做法）。
 */
public record OidcProviderResponseDTO(
        String id,
        String code,
        String displayName,
        String issuer,
        String clientId,
        boolean clientSecretConfigured,
        String scopes,
        String signingAlgs,
        String allowedEmailDomains,
        String enforceForDomains,
        boolean autoProvision,
        String emailLinkMode,
        String defaultRole,
        boolean fetchUserinfo,
        boolean enabled
) {
}
