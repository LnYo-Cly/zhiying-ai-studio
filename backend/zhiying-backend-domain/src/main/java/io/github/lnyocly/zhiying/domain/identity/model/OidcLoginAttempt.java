package io.github.lnyocly.zhiying.domain.identity.model;

import java.time.Instant;

/**
 * 一次 OIDC 登录事务（设计 §3.2）。只存在于服务端一次性存储里：key 是 state，
 * TTL 600s，读取即删除（GETDEL）。`returnTo` 在 authorize 时校验后写入，回调不接受客户端跳转目标。
 */
public record OidcLoginAttempt(
        String providerCode,
        String issuer,
        String nonce,
        String codeVerifier,
        String redirectUri,
        String returnTo,
        String linkUserId,
        Instant createdAt
) {
}
