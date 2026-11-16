package io.github.lnyocly.zhiying.domain.identity.model;

/**
 * userinfo 响应里本设计用到的字段。`sub` 必须与 ID Token 的 `sub` 相等（裁决 #6 / OIDC Core）。
 */
public record OidcUserInfo(String subject, String email, Boolean emailVerified, String name) {
}
