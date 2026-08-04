package io.github.lnyocly.zhiying.domain.identity.adapter.port;

public interface EmailVerificationMailPort {
    void send(String email, String displayName, String token, long expiresInSeconds);
}
