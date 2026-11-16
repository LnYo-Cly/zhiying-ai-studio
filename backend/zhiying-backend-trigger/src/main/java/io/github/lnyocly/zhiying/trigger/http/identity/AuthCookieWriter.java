package io.github.lnyocly.zhiying.trigger.http.identity;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.identity.dto.AuthSessionResponseDTO;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.ResponseCookie;

import java.time.Duration;

/**
 * 认证 cookie 的唯一写入点：密码登录（AuthController）与 OIDC 登录（OidcAuthController）
 * 必须下发完全一致的一套 cookie（契约 auth-session-cookie-v1）。
 * <p>`Path` 必须是 `/`：浏览器侧请求走 `/api/backend` 代理前缀，窄 Path 会导致 cookie
 * 既到不了 refresh 也到不了 RSC 门禁。
 */
final class AuthCookieWriter {

    static final String REFRESH_COOKIE = "zhiying_rt";
    // 用户快照 cookie：仅 userId/email/displayName/roles 的 JSON（无凭据），供服务端组件
    // SSR 首帧直接渲染已登录外观，消除 Flash of Logged-Out Content（契约 v1 附录）。
    static final String USER_COOKIE = "zhiying_u";
    // OIDC 登录事务的浏览器绑定（§3.2）；回调时 query 的 state 必须与它一致。
    static final String OIDC_STATE_COOKIE = "zhiying_oidc_state";
    static final String COOKIE_PATH = "/";
    static final long OIDC_STATE_MAX_AGE_SECONDS = 600;

    private final boolean cookieSecure;
    private final ObjectMapper objectMapper;

    AuthCookieWriter(boolean cookieSecure, ObjectMapper objectMapper) {
        this.cookieSecure = cookieSecure;
        this.objectMapper = objectMapper;
    }

    void setRefreshCookie(HttpServletResponse response, String token, long maxAgeSeconds) {
        response.addHeader("Set-Cookie", refreshCookie(token).maxAge(Duration.ofSeconds(maxAgeSeconds)).build().toString());
    }

    void clearRefreshCookie(HttpServletResponse response) {
        response.addHeader("Set-Cookie", refreshCookie("").maxAge(Duration.ZERO).build().toString());
    }

    void setUserCookie(HttpServletResponse response, AuthSessionResponseDTO session) {
        try {
            String value = java.net.URLEncoder.encode(
                    objectMapper.writeValueAsString(session.user()), java.nio.charset.StandardCharsets.UTF_8);
            response.addHeader("Set-Cookie", userCookie(value)
                    .maxAge(Duration.ofSeconds(session.refreshExpiresInSeconds()))
                    .build().toString());
        } catch (Exception ignore) {
            // 快照 cookie 仅为 SSR 首帧优化，序列化失败不阻断登录主流程
        }
    }

    void clearUserCookie(HttpServletResponse response) {
        response.addHeader("Set-Cookie", userCookie("").maxAge(Duration.ZERO).build().toString());
    }

    void setStateCookie(HttpServletResponse response, String state) {
        response.addHeader("Set-Cookie", ResponseCookie.from(OIDC_STATE_COOKIE, state)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(COOKIE_PATH)
                .maxAge(Duration.ofSeconds(OIDC_STATE_MAX_AGE_SECONDS))
                .build().toString());
    }

    void clearStateCookie(HttpServletResponse response) {
        response.addHeader("Set-Cookie", ResponseCookie.from(OIDC_STATE_COOKIE, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(COOKIE_PATH)
                .maxAge(Duration.ZERO)
                .build().toString());
    }

    private ResponseCookie.ResponseCookieBuilder refreshCookie(String token) {
        return ResponseCookie.from(REFRESH_COOKIE, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(COOKIE_PATH);
    }

    private ResponseCookie.ResponseCookieBuilder userCookie(String value) {
        return ResponseCookie.from(USER_COOKIE, value)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(COOKIE_PATH);
    }
}
