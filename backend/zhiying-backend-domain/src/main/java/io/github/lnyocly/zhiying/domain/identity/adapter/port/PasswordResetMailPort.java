package io.github.lnyocly.zhiying.domain.identity.adapter.port;

/**
 * 密码重置邮件端口（与 EmailVerificationMailPort 同构，可换任意邮件实现）。
 */
public interface PasswordResetMailPort {
    void send(String to, String displayName, String token, long expiresInSeconds);
}
