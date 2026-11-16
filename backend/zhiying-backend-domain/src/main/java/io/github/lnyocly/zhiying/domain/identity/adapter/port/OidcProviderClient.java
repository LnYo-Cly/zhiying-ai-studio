package io.github.lnyocly.zhiying.domain.identity.adapter.port;

import io.github.lnyocly.zhiying.domain.identity.model.OidcProviderMetadata;
import io.github.lnyocly.zhiying.domain.identity.model.OidcTokenResponse;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUserInfo;

/**
 * 四个出站点（discovery / jwks / token / userinfo）里除 JWKS 之外的三个，
 * 实现必须复用出站守卫（§6.5/§6.6）。`invalidate` 供管理端保存/停用提供方时主动失效缓存。
 */
public interface OidcProviderClient {

    OidcProviderMetadata metadata(String issuer);

    OidcTokenResponse exchangeCode(String issuer, String clientId, String clientSecret,
                                   String code, String redirectUri, String codeVerifier);

    OidcUserInfo userInfo(String issuer, String accessToken);

    void invalidate(String issuer);
}
