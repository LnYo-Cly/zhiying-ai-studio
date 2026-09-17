package io.github.lnyocly.zhiying.infrastructure.identity.adapter.port;

import cn.dev33.satoken.exception.SaTokenException;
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
    public TokenPair refresh(String refreshToken) {
        String userId = SaTempUtil.parseToken(refreshToken, String.class);
        if (userId == null) {
            // rt 无效/过期/已被消费（含重放）：SaTokenException → 401 auth_token_invalid
            throw new SaTokenException("refresh token invalid or already consumed");
        }
        // 换旧：先消费旧 rt 再签发新会话；旧 rt 重放时 parseToken 得 null，走上面 401
        SaTempUtil.deleteToken(refreshToken);
        return create(userId);
    }
    public void logout(String refreshToken) {
        StpUtil.logout();
        if (refreshToken != null && !refreshToken.isBlank()) SaTempUtil.deleteToken(refreshToken);
    }

    public void kickout(String userId) {
        if (userId == null || userId.isBlank()) return;
        StpUtil.kickout(userId);
    }
}
