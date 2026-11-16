package io.github.lnyocly.zhiying.domain.identity.adapter.port;

import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenClaims;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenExpectations;

/**
 * ID Token 验签 + claim 校验（§3.4）。实现只接受 RS256/PS256/ES256，拒绝 none 与全部 HS*。
 */
public interface IdTokenVerifier {

    OidcIdTokenClaims verify(String idToken, OidcIdTokenExpectations expectations);
}
