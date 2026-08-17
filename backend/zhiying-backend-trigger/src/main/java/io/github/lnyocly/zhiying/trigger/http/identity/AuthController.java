package io.github.lnyocly.zhiying.trigger.http.identity;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.*;
import io.github.lnyocly.zhiying.cases.identity.IAuthCase;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.List;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    static final String REFRESH_COOKIE = "zhiying_rt";
    // 用户快照 cookie：仅 userId/email/displayName/roles 的 JSON（无凭据），供服务端组件
    // SSR 首帧直接渲染已登录外观，消除 Flash of Logged-Out Content（契约 v1 附录）。
    static final String USER_COOKIE = "zhiying_u";
    // Path 必须是 /：浏览器侧请求走 /api/backend/api/v1/auth/* 代理前缀，窄 Path 会导致
    // cookie 既到不了 refresh 也到不了 RSC 门禁（契约 auth-session-cookie-v1）。
    static final String REFRESH_COOKIE_PATH = "/";

    private final IAuthCase authService;
    private final boolean cookieSecure;
    private final List<String> allowedOrigins;
    private final com.fasterxml.jackson.databind.ObjectMapper objectMapper;

    public AuthController(
            IAuthCase authService,
            @Value("${zhiying.auth.cookie.secure:true}") boolean cookieSecure,
            @Value("${zhiying.auth.cookie.allowed-origins:}") List<String> allowedOrigins,
            com.fasterxml.jackson.databind.ObjectMapper objectMapper
    ) {
        this.authService = authService;
        this.cookieSecure = cookieSecure;
        this.allowedOrigins = allowedOrigins;
        this.objectMapper = objectMapper;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public EmailVerificationSentResponseDTO register(@Valid @RequestBody RegisterRequestDTO request) {
        return authService.register(request);
    }

    @PostMapping("/forgot-password")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public io.github.lnyocly.zhiying.api.identity.dto.ForgotPasswordSentResponseDTO forgotPassword(
            @Valid @RequestBody io.github.lnyocly.zhiying.api.identity.dto.ForgotPasswordRequestDTO request) {
        return authService.forgotPassword(request.email());
    }

    @PostMapping("/reset-password")
    public io.github.lnyocly.zhiying.api.identity.dto.ResetPasswordResponseDTO resetPassword(
            @Valid @RequestBody io.github.lnyocly.zhiying.api.identity.dto.ResetPasswordRequestDTO request) {
        return authService.resetPassword(request.token(), request.newPassword());
    }

    @PostMapping("/verify-email")
    public AuthSessionResponseDTO verifyEmail(@Valid @RequestBody VerifyEmailRequestDTO request, HttpServletResponse response) {
        AuthSessionResponseDTO session = authService.verifyEmail(request.token());
        setRefreshCookie(response, session.refreshToken(), session.refreshExpiresInSeconds());
        setUserCookie(response, session);
        return session;
    }

    @PostMapping("/login")
    public AuthSessionResponseDTO login(@Valid @RequestBody LoginRequestDTO request, HttpServletResponse response) {
        AuthSessionResponseDTO session = authService.login(request);
        setRefreshCookie(response, session.refreshToken(), session.refreshExpiresInSeconds());
        setUserCookie(response, session);
        return session;
    }

    @PostMapping("/refresh")
    public AuthSessionResponseDTO refresh(
            @Valid @RequestBody(required = false) RefreshRequestDTO request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        checkOrigin(httpRequest);
        String refreshToken = resolveRefreshToken(request == null ? null : request.refreshToken(), httpRequest);
        try {
            if (refreshToken == null) {
                throw new ApiProblem(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期", false);
            }
            AuthSessionResponseDTO session = authService.refresh(refreshToken);
            setRefreshCookie(httpResponse, session.refreshToken(), session.refreshExpiresInSeconds());
            setUserCookie(httpResponse, session);
            return session;
        } catch (RuntimeException exception) {
            clearRefreshCookie(httpResponse);
            clearUserCookie(httpResponse);
            throw exception;
        }
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(
            @RequestBody(required = false) LogoutRequestDTO request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        try {
            authService.logout(resolveRefreshToken(request == null ? null : request.refreshToken(), httpRequest));
        } finally {
            // 幂等：无论撤销是否成功，本地 cookie 必须清掉
            clearRefreshCookie(httpResponse);
            clearUserCookie(httpResponse);
        }
    }

    @GetMapping("/me")
    public UserResponseDTO me() {
        return authService.me();
    }

    /** body 优先（兼容期），否则取 zhiying_rt cookie；都没有时返回 null。 */
    private String resolveRefreshToken(String bodyToken, HttpServletRequest request) {
        if (bodyToken != null && !bodyToken.isBlank()) {
            return bodyToken;
        }
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie cookie : cookies) {
                if (REFRESH_COOKIE.equals(cookie.getName()) && !cookie.getValue().isBlank()) {
                    return cookie.getValue();
                }
            }
        }
        return null;
    }

    /** SameSite=Lax 之外的 CSRF 纵深防御：带 Origin 时必须同源或在允许清单内。 */
    private void checkOrigin(HttpServletRequest request) {
        String origin = request.getHeader("Origin");
        if (origin == null || origin.isBlank() || allowedOrigins.contains(origin) || origin.equals(requestBaseUrl(request))) {
            return;
        }
        throw new ApiProblem(HttpStatus.UNAUTHORIZED, "auth_origin_rejected", "请求来源不被允许", false);
    }

    private String requestBaseUrl(HttpServletRequest request) {
        // 代理链路（Next /api/backend 转发）下 serverName 是 127.0.0.1:8080，
        // 必须优先以 X-Forwarded-Host/Proto 重建浏览器可见的来源，否则同源请求被误拒。
        String forwardedHost = request.getHeader("X-Forwarded-Host");
        String forwardedProto = request.getHeader("X-Forwarded-Proto");
        if (forwardedHost != null && !forwardedHost.isBlank()) {
            String host = forwardedHost.split(",")[0].trim();
            String scheme = forwardedProto != null && !forwardedProto.isBlank()
                    ? forwardedProto.split(",")[0].trim()
                    : request.getScheme();
            return scheme + "://" + host;
        }
        int port = request.getServerPort();
        boolean defaultPort = (request.isSecure() && port == 443) || (!request.isSecure() && port == 80);
        return request.getScheme() + "://" + request.getServerName() + (defaultPort ? "" : ":" + port);
    }

    private void setRefreshCookie(HttpServletResponse response, String token, long maxAgeSeconds) {
        response.addHeader("Set-Cookie", refreshCookie(token).maxAge(Duration.ofSeconds(maxAgeSeconds)).build().toString());
    }

    private void clearRefreshCookie(HttpServletResponse response) {
        response.addHeader("Set-Cookie", refreshCookie("").maxAge(Duration.ZERO).build().toString());
    }

    private void setUserCookie(HttpServletResponse response, AuthSessionResponseDTO session) {
        try {
            String value = java.net.URLEncoder.encode(
                    objectMapper.writeValueAsString(session.user()), java.nio.charset.StandardCharsets.UTF_8);
            response.addHeader("Set-Cookie", ResponseCookie.from(USER_COOKIE, value)
                    .httpOnly(true)
                    .secure(cookieSecure)
                    .sameSite("Lax")
                    .path(REFRESH_COOKIE_PATH)
                    .maxAge(Duration.ofSeconds(session.refreshExpiresInSeconds()))
                    .build().toString());
        } catch (Exception ignore) {
            // 快照 cookie 仅为 SSR 首帧优化，序列化失败不阻断登录主流程
        }
    }

    private void clearUserCookie(HttpServletResponse response) {
        response.addHeader("Set-Cookie", ResponseCookie.from(USER_COOKIE, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(REFRESH_COOKIE_PATH)
                .maxAge(Duration.ZERO)
                .build().toString());
    }

    private ResponseCookie.ResponseCookieBuilder refreshCookie(String token) {
        return ResponseCookie.from(REFRESH_COOKIE, token)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(REFRESH_COOKIE_PATH);
    }
}
