package io.github.lnyocly.zhiying.trigger.http.monitor;

import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.Signature;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Y6-PR1 日志脱敏：OIDC 回调的 code/state/nonce/PKCE 与任何 token 都不得进请求日志。
 * 走 OIDC 回调的键名，断言脱敏后的 args 只有 ***。
 */
class RequestLogAspectSensitiveTest {

    @AfterEach
    void clearContext() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void masksOidcCallbackArguments() throws Throwable {
        RequestLogStore store = new RequestLogStore();
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/auth/oidc/corp/callback");
        MockHttpServletResponse response = new MockHttpServletResponse();
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request, response));

        Map<String, Object> callbackParams = new LinkedHashMap<>();
        callbackParams.put("code", "idp-auth-code-value");
        callbackParams.put("state", "state-value");
        callbackParams.put("nonce", "nonce-value");
        callbackParams.put("code_verifier", "verifier-value");
        callbackParams.put("id_token", "id-token-value");
        callbackParams.put("refresh_token", "refresh-token-value");

        RequestLogAspect aspect = new RequestLogAspect(store);
        // 回调失败时才会被记录（GET 成功且快的不记），这正是设计点名的泄露路径
        assertThrows(IllegalStateException.class, () -> aspect.around(joinPoint(callbackParams, true)));

        String args = store.snapshot(1, 10, entry -> true).items().get(0).args();
        for (String secret : new String[]{"idp-auth-code-value", "state-value", "nonce-value",
                "verifier-value", "id-token-value", "refresh-token-value"}) {
            assertFalse(args.contains(secret), secret + " leaked into request log args: " + args);
        }
        assertTrue(args.contains("\"code\":\"***\""), args);
    }

    @Test
    void masksTokenEndpointResponseBody() throws Throwable {
        RequestLogStore store = new RequestLogStore();
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/auth/oidc/corp/callback");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request, new MockHttpServletResponse()));

        Map<String, Object> tokenResponse = new LinkedHashMap<>();
        tokenResponse.put("access_token", "access-token-value");
        tokenResponse.put("refresh_token", "refresh-token-value");
        tokenResponse.put("id_token", "id-token-value");

        RequestLogAspect aspect = new RequestLogAspect(store);
        aspect.around(joinPoint(tokenResponse));

        String result = store.snapshot(1, 10, entry -> true).items().get(0).result();
        assertFalse(result.contains("access-token-value"), result);
        assertFalse(result.contains("id-token-value"), result);
        assertFalse(result.contains("refresh-token-value"), result);
    }

    @Test
    void masksCallbackRequestDtoFieldsAndAdminClientSecret() throws Throwable {
        RequestLogStore store = new RequestLogStore();
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/admin/oidc-providers");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request, new MockHttpServletResponse()));

        RequestLogAspect aspect = new RequestLogAspect(store);
        aspect.around(joinPoint(new io.github.lnyocly.zhiying.api.identity.dto.OidcCallbackRequestDTO(
                "idp-auth-code-value", "state-value", null)));
        aspect.around(joinPoint(new io.github.lnyocly.zhiying.api.identity.dto.OidcProviderRequestDTO(
                "corp", "Corp", "https://idp.example.test", "client-id", "admin-client-secret",
                null, null, null, null, null, null, null, null, true)));

        // snapshot 是"最新在前"：先记回调，后记管理端
        String adminArgs = store.snapshot(1, 10, entry -> true).items().get(0).args();
        String callbackArgs = store.snapshot(1, 10, entry -> true).items().get(1).args();
        assertFalse(callbackArgs.contains("idp-auth-code-value"), callbackArgs);
        assertFalse(callbackArgs.contains("state-value"), callbackArgs);
        assertFalse(adminArgs.contains("admin-client-secret"), adminArgs);
    }

    private ProceedingJoinPoint joinPoint(Object argument) throws Throwable {
        return joinPoint(argument, false);
    }

    private ProceedingJoinPoint joinPoint(Object argument, boolean fail) throws Throwable {
        ProceedingJoinPoint joinPoint = mock(ProceedingJoinPoint.class);
        Signature signature = mock(Signature.class);
        when(signature.getDeclaringType()).thenReturn(RequestLogAspectSensitiveTest.class);
        when(signature.getName()).thenReturn("callback");
        when(joinPoint.getSignature()).thenReturn(signature);
        when(joinPoint.getArgs()).thenReturn(new Object[]{argument});
        if (fail) {
            when(joinPoint.proceed()).thenThrow(new IllegalStateException("callback failed"));
        } else {
            when(joinPoint.proceed()).thenReturn(argument);
        }
        return joinPoint;
    }
}
