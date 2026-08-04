package io.github.lnyocly.zhiying.infrastructure.identity.security;

import cn.dev33.satoken.stp.StpUtil;
import cn.dev33.satoken.temp.SaTempUtil;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class SessionTokenService {

    private final long refreshTimeoutSeconds;

    public SessionTokenService(@Value("${zhiying.auth.refresh-timeout-seconds:604800}") long refreshTimeoutSeconds) {
        this.refreshTimeoutSeconds = refreshTimeoutSeconds;
    }

    public TokenPair create(String userId) {
        StpUtil.login(userId);
        return new TokenPair(
                userId,
                StpUtil.getTokenValue(),
                SaTempUtil.createToken(userId, refreshTimeoutSeconds),
                StpUtil.getTokenTimeout(),
                refreshTimeoutSeconds
        );
    }

    public TokenPair refresh(String refreshToken) {
        return create(SaTempUtil.parseToken(refreshToken, String.class));
    }

    public void logout(String refreshToken) {
        StpUtil.logout();
        if (refreshToken != null && !refreshToken.isBlank()) {
            SaTempUtil.deleteToken(refreshToken);
        }
    }

    public record TokenPair(
            String userId,
            String accessToken,
            String refreshToken,
            long accessExpiresInSeconds,
            long refreshExpiresInSeconds
    ) {
    }
}
