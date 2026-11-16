package io.github.lnyocly.zhiying.domain.identity.model;

/**
 * token 端点响应中本设计用到的两个字段。两者都只在本次请求内存里活一次，不落库、不进会话。
 */
public record OidcTokenResponse(String idToken, String accessToken) {
}
