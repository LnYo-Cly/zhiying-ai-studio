package io.github.lnyocly.zhiying.domain.identity.model;

/**
 * 验签与 claim 校验都通过后的 ID Token 事实。任一校验失败统一抛
 * {@link OidcIdTokenInvalidException}，不区分具体原因给前端（§3.4 第 4 条）。
 */
public record OidcIdTokenClaims(String subject, String email, Boolean emailVerified, String name) {
}
