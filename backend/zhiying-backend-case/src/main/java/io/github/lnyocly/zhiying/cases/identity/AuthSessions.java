package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.identity.dto.AuthSessionResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.UserResponseDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.SessionTokenPort;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;

import java.util.List;

/**
 * 会话响应体的唯一装配点：密码登录（AuthCaseImpl）与 OIDC 登录（OidcLoginCaseImpl）
 * 必须下发一模一样的一套会话，否则刷新/SSR 的契约会出现第二份事实。
 */
public final class AuthSessions {

    private AuthSessions() {
    }

    public static AuthSessionResponseDTO of(SessionTokenPort.TokenPair pair, UserEntity user) {
        String role = user.getRole();
        return new AuthSessionResponseDTO(
                "auth-session.v1",
                pair.accessToken(),
                pair.refreshToken(),
                "Bearer",
                pair.accessExpiresInSeconds(),
                pair.refreshExpiresInSeconds(),
                new UserResponseDTO(user.getId(), user.getEmail(), user.getDisplayName(),
                        role == null || role.isBlank() ? List.of("user") : List.of(role))
        );
    }
}
