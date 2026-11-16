package io.github.lnyocly.zhiying.api.identity.dto;

/**
 * 管理端提供方写模型。`clientSecret` 留空表示"不改密钥"（照 BYOK 凭据的既有语义）。
 * `autoProvision` / `emailLinkMode` 只落库，PR1 的登录路径不读（账号策略在 PR2）。
 */
public record OidcProviderRequestDTO(
        String code,
        String displayName,
        String issuer,
        String clientId,
        String clientSecret,
        String scopes,
        String signingAlgs,
        String allowedEmailDomains,
        String enforceForDomains,
        Boolean autoProvision,
        String emailLinkMode,
        String defaultRole,
        Boolean fetchUserinfo,
        Boolean enabled
) {
}
