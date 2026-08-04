package io.github.lnyocly.zhiying.domain.identity.adapter.port;

public interface SessionTokenPort {
    TokenPair create(String userId);
    TokenPair refresh(String refreshToken);
    void logout(String refreshToken);

    record TokenPair(
            String userId,
            String accessToken,
            String refreshToken,
            long accessExpiresInSeconds,
            long refreshExpiresInSeconds
    ) {
    }
}
