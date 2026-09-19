package io.github.lnyocly.zhiying.domain.billing.model;

import java.time.Instant;

/**
 * 用户级 BYOK 凭据（ai_user_credential）。secretCiphertext 仅用于域内/基础设施加解密，
 * API 出参一律用 secretLast4 掩码，不回传密文。
 */
public record UserProviderCredential(
        String credentialId,
        String ownerUserId,
        String platformCode,
        /** 用户自有中转地址；空 = 沿用渠道 base_url。 */
        String baseUrl,
        String secretCiphertext,
        String secretLast4,
        boolean enabled,
        Instant createdAt,
        Instant updatedAt
) {
}
