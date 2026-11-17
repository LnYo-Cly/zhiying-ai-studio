package io.github.lnyocly.zhiying.api.identity;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.AuthSessionResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.EmailVerificationSentResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.LoginRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.RegisterRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.UserResponseDTO;
import io.github.lnyocly.zhiying.cases.identity.IAuthCase;
import io.github.lnyocly.zhiying.trigger.http.identity.AuthController;
import io.github.lnyocly.zhiying.trigger.http.support.ApiExceptionHandler;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.List;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup;

class AuthControllerCookieTest {

    private final FakeAuthCase authCase = new FakeAuthCase();
    /** 本类只覆盖密码路径的 cookie 行为；登录方式接口由 OidcLoginMethodsCaseTest 覆盖。 */
    private final io.github.lnyocly.zhiying.cases.identity.oidc.OidcLoginMethodsCaseImpl loginMethods =
            org.mockito.Mockito.mock(io.github.lnyocly.zhiying.cases.identity.oidc.OidcLoginMethodsCaseImpl.class);

    private MockMvc mvc(boolean secure, List<String> allowedOrigins) {
        return standaloneSetup(new AuthController(authCase, loginMethods, secure, allowedOrigins,
                new com.fasterxml.jackson.databind.ObjectMapper()))
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
    }

    @Test
    void loginSetsRefreshCookieWithContractAttributes() throws Exception {
        MvcResult result = mvc(true, List.of())
                .perform(post("/api/v1/auth/login")
                        .contentType("application/json")
                        .content("{\"email\":\"creator@example.com\",\"password\":\"minimum-10-chars\"}"))
                .andExpect(status().isOk())
                .andReturn();

        String setCookie = result.getResponse().getHeader("Set-Cookie");
        assertTrue(setCookie.startsWith("zhiying_rt=login-refresh"));
        assertTrue(setCookie.contains("HttpOnly"));
        assertTrue(setCookie.contains("Secure"));
        assertTrue(setCookie.contains("SameSite=Lax"));
        assertTrue(setCookie.contains("Path=/"));
        assertTrue(setCookie.contains("Max-Age=604800"));
    }

    @Test
    void verifyEmailSetsRefreshCookie() throws Exception {
        MvcResult result = mvc(true, List.of())
                .perform(post("/api/v1/auth/verify-email")
                        .contentType("application/json")
                        .content("{\"token\":\"verify-token\"}"))
                .andExpect(status().isOk())
                .andReturn();

        assertTrue(result.getResponse().getHeader("Set-Cookie").startsWith("zhiying_rt=login-refresh"));
    }

    @Test
    void refreshWithoutBodyReadsCookieAndRotatesIt() throws Exception {
        authCase.nextRefreshToken = "rotated-refresh";

        MvcResult result = mvc(true, List.of())
                .perform(post("/api/v1/auth/refresh")
                        .cookie(new Cookie("zhiying_rt", "cookie-refresh")))
                .andExpect(status().isOk())
                .andReturn();

        assertEquals("cookie-refresh", authCase.lastRefreshToken);
        assertTrue(result.getResponse().getHeader("Set-Cookie").startsWith("zhiying_rt=rotated-refresh"));
    }

    @Test
    void refreshPrefersBodyTokenOverCookie() throws Exception {
        mvc(true, List.of())
                .perform(post("/api/v1/auth/refresh")
                        .contentType("application/json")
                        .content("{\"refreshToken\":\"body-refresh\"}")
                        .cookie(new Cookie("zhiying_rt", "cookie-refresh")))
                .andExpect(status().isOk());

        assertEquals("body-refresh", authCase.lastRefreshToken);
    }

    @Test
    void refreshWithoutAnyTokenClearsCookieAndReturns401() throws Exception {
        MvcResult result = mvc(true, List.of())
                .perform(post("/api/v1/auth/refresh"))
                .andExpect(status().isUnauthorized())
                .andReturn();

        String setCookie = result.getResponse().getHeader("Set-Cookie");
        assertTrue(setCookie.startsWith("zhiying_rt="));
        assertTrue(setCookie.contains("Max-Age=0"));
    }

    @Test
    void refreshFailureClearsCookie() throws Exception {
        authCase.failRefresh = true;

        MvcResult result = mvc(true, List.of())
                .perform(post("/api/v1/auth/refresh")
                        .cookie(new Cookie("zhiying_rt", "cookie-refresh")))
                .andExpect(status().isUnauthorized())
                .andReturn();

        assertTrue(result.getResponse().getHeader("Set-Cookie").contains("Max-Age=0"));
    }

    @Test
    void logoutRevokesCookieTokenAndClearsCookie() throws Exception {
        MvcResult result = mvc(true, List.of())
                .perform(post("/api/v1/auth/logout")
                        .cookie(new Cookie("zhiying_rt", "cookie-refresh")))
                .andExpect(status().isNoContent())
                .andReturn();

        assertEquals("cookie-refresh", authCase.lastLogoutToken);
        assertTrue(result.getResponse().getHeader("Set-Cookie").contains("Max-Age=0"));
    }

    @Test
    void refreshRejectsForeignOrigin() throws Exception {
        mvc(true, List.of())
                .perform(post("/api/v1/auth/refresh")
                        .header("Origin", "https://evil.example")
                        .cookie(new Cookie("zhiying_rt", "cookie-refresh")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void refreshAllowsSameOriginAndConfiguredOrigin() throws Exception {
        mvc(true, List.of())
                .perform(post("/api/v1/auth/refresh")
                        .header("Origin", "http://localhost")
                        .cookie(new Cookie("zhiying_rt", "cookie-refresh")))
                .andExpect(status().isOk());

        mvc(true, List.of("https://partner.example"))
                .perform(post("/api/v1/auth/refresh")
                        .header("Origin", "https://partner.example")
                        .cookie(new Cookie("zhiying_rt", "cookie-refresh")))
                .andExpect(status().isOk());
    }

    @Test
    void secureAttributeFollowsConfig() throws Exception {
        MvcResult result = mvc(false, List.of())
                .perform(post("/api/v1/auth/login")
                        .contentType("application/json")
                        .content("{\"email\":\"creator@example.com\",\"password\":\"minimum-10-chars\"}"))
                .andExpect(status().isOk())
                .andReturn();

        assertFalse(result.getResponse().getHeader("Set-Cookie").contains("Secure"));
    }

    private static final class FakeAuthCase implements IAuthCase {
        String lastRefreshToken;
        String lastLogoutToken;
        String nextRefreshToken = "login-refresh";
        boolean failRefresh;

        @Override
        public EmailVerificationSentResponseDTO register(RegisterRequestDTO request) {
            return new EmailVerificationSentResponseDTO("email-verification-sent.v1", request.email(), 1800);
        }

        @Override
        public io.github.lnyocly.zhiying.api.identity.dto.ForgotPasswordSentResponseDTO forgotPassword(String email) {
            return new io.github.lnyocly.zhiying.api.identity.dto.ForgotPasswordSentResponseDTO(email, 1800);
        }

        @Override
        public io.github.lnyocly.zhiying.api.identity.dto.ResetPasswordResponseDTO resetPassword(String token, String newPassword) {
            return new io.github.lnyocly.zhiying.api.identity.dto.ResetPasswordResponseDTO(true);
        }

        @Override
        public AuthSessionResponseDTO verifyEmail(String token) {
            return session(nextRefreshToken);
        }

        @Override
        public AuthSessionResponseDTO login(LoginRequestDTO request) {
            return session(nextRefreshToken);
        }

        @Override
        public AuthSessionResponseDTO refresh(String refreshToken) {
            lastRefreshToken = refreshToken;
            if (failRefresh) {
                throw new ApiProblem(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期", false);
            }
            return session(nextRefreshToken);
        }

        @Override
        public void logout(String refreshToken) {
            lastLogoutToken = refreshToken;
        }

        @Override
        public UserResponseDTO me() {
            return user();
        }

        private AuthSessionResponseDTO session(String refreshToken) {
            return new AuthSessionResponseDTO("auth-session.v1", "access-1", refreshToken,
                    "Bearer", 900, 604800, user());
        }

        private UserResponseDTO user() {
            return new UserResponseDTO("usr_1", "creator@example.com", "Creator", List.of("user"));
        }
    }
}
