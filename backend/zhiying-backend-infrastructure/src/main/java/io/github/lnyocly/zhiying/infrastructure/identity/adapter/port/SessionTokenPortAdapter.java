package io.github.lnyocly.zhiying.infrastructure.identity.adapter.port;

import cn.dev33.satoken.stp.StpUtil;
import cn.dev33.satoken.temp.SaTempUtil;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.SessionTokenPort;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class SessionTokenPortAdapter implements SessionTokenPort {
    private final long refreshTimeoutSeconds;
    public SessionTokenPortAdapter(@Value("${zhiying.auth.refresh-timeout-seconds:604800}") long refreshTimeoutSeconds) {
        this.refreshTimeoutSeconds = refreshTimeoutSeconds;
    }
    public TokenPair create(String userId) {
        StpUtil.login(userId);
        return new TokenPair(userId, StpUtil.getTokenValue(), SaTempUtil.createToken(userId, refreshTimeoutSeconds),
                StpUtil.getTokenTimeout(), refreshTimeoutSeconds);
    }
    public TokenPair refresh(String refreshToken) { return create(SaTempUtil.parseToken(refreshToken, String.class)); }
    public void logout(String refreshToken) {
        StpUtil.logout();
        if (refreshToken != null && !refreshToken.isBlank()) SaTempUtil.deleteToken(refreshToken);
    }

    public void kickout(String userId) {
        if (userId == null || userId.isBlank()) return;
        StpUtil.kickout(userId);
    }
}
