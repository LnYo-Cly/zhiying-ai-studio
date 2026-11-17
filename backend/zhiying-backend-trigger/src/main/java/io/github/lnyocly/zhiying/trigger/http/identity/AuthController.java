package io.github.lnyocly.zhiying.trigger.http.identity;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.*;
import io.github.lnyocly.zhiying.cases.identity.IAuthCase;
import io.github.lnyocly.zhiying.cases.identity.oidc.OidcLoginMethodsCaseImpl;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final IAuthCase authService;
    private final OidcLoginMethodsCaseImpl loginMethodsCase;
    private final List<String> allowedOrigins;
    private final AuthCookieWriter cookies;

    public AuthController(
            IAuthCase authService,
            OidcLoginMethodsCaseImpl loginMethodsCase,
            @Value("${zhiying.auth.cookie.secure:true}") boolean cookieSecure,
            @Value("${zhiying.auth.cookie.allowed-origins:}") List<String> allowedOrigins,
            com.fasterxml.jackson.databind.ObjectMapper objectMapper
    ) {
        this.authService = authService;
        this.loginMethodsCase = loginMethodsCase;
        this.allowedOrigins = allowedOrigins;
        this.cookies = new AuthCookieWriter(cookieSecure, objectMapper);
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
        cookies.setRefreshCookie(response, session.refreshToken(), session.refreshExpiresInSeconds());
        cookies.setUserCookie(response, session);
        return session;
    }

    @PostMapping("/login")
    public AuthSessionResponseDTO login(@Valid @RequestBody LoginRequestDTO request, HttpServletResponse response) {
        AuthSessionResponseDTO session = authService.login(request);
        cookies.setRefreshCookie(response, session.refreshToken(), session.refreshExpiresInSeconds());
        cookies.setUserCookie(response, session);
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
            cookies.setRefreshCookie(httpResponse, session.refreshToken(), session.refreshExpiresInSeconds());
            cookies.setUserCookie(httpResponse, session);
            return session;
        } catch (RuntimeException exception) {
            cookies.clearRefreshCookie(httpResponse);
            cookies.clearUserCookie(httpResponse);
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
            cookies.clearRefreshCookie(httpResponse);
            cookies.clearUserCookie(httpResponse);
        }
    }

    @GetMapping("/me")
    public UserResponseDTO me() {
        return authService.me();
    }

    /** 登录方式自助查询（设计 §7）；不在匿名白名单里，必须已登录。 */
    @GetMapping("/login-methods")
    public LoginMethodsResponseDTO loginMethods() {
        return loginMethodsCase.methods();
    }

    /** 解除当前用户名下的外部身份（设计 §4.5）；成功无响应体。 */
    @DeleteMapping("/external-accounts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlinkExternalAccount(@PathVariable String id) {
        loginMethodsCase.unlink(id);
    }

    /** body 优先（兼容期），否则取 zhiying_rt cookie；都没有时返回 null。 */
    private String resolveRefreshToken(String bodyToken, HttpServletRequest request) {
        if (bodyToken != null && !bodyToken.isBlank()) {
            return bodyToken;
        }
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie cookie : cookies) {
                if (AuthCookieWriter.REFRESH_COOKIE.equals(cookie.getName()) && !cookie.getValue().isBlank()) {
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
}
