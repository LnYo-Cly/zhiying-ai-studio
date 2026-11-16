package io.github.lnyocly.zhiying.domain.identity.model;

import java.util.List;

/**
 * 一次 ID Token 校验的期望值：issuer/audience 来自本库配置，nonce 来自服务端事务记录，
 * 算法白名单来自提供方配置（可在 RS256/PS256/ES256 内收窄）。
 */
public record OidcIdTokenExpectations(
        String issuer,
        String clientId,
        String nonce,
        List<String> allowedAlgs,
        long clockSkewSeconds
) {
}
