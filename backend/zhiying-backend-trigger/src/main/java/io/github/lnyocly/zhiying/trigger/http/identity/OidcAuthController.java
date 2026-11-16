package io.github.lnyocly.zhiying.trigger.http.identity;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.OidcAuthorizeResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.OidcCallbackRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderSummaryResponseDTO;
import io.github.lnyocly.zhiying.cases.identity.oidc.OidcLoginCaseImpl;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * OIDC 协议入口（设计 §3.1）。
 * <p>三个匿名端点（providers / authorize / callback）在 {@code SaTokenSecurityConfig} 的白名单里；
 * `link` **不在**白名单——它必须已登录，靠 Bearer 拿当前用户。
 */
@RestController
@RequestMapping("/api/v1/auth/oidc")
public class OidcAuthController {

    private final OidcLoginCaseImpl oidcCase;
    private final AuthCookieWriter cookies;

    public OidcAuthController(
            OidcLoginCaseImpl oidcCase,
            @Value("${zhiying.auth.cookie.secure:true}") boolean cookieSecure,
            com.fasterxml.jackson.databind.ObjectMapper objectMapper
    ) {
        this.oidcCase = oidcCase;
        this.cookies = new AuthCookieWriter(cookieSecure, objectMapper);
    }

    @GetMapping("/providers")
    public List<OidcProviderSummaryResponseDTO> providers() {
        return oidcCase.listProviders();
    }

    @GetMapping("/{code}/authorize")
    public void authorize(@PathVariable String code,
                          @RequestParam(required = false) String returnTo,
                          HttpServletResponse response) {
        OidcLoginCaseImpl.AuthorizeResult result;
        try {
            result = oidcCase.authorize(code, returnTo);
        } catch (ApiProblem problem) {
            redirect(response, loginError(problem));
            return;
        }
        cookies.setStateCookie(response, result.state());
        redirect(response, result.authorizeUrl());
    }

    @GetMapping("/{code}/callback")
    public void callback(@PathVariable String code,
                         OidcCallbackRequestDTO params,
                         @CookieValue(name = AuthCookieWriter.OIDC_STATE_COOKIE, required = false) String stateCookie,
                         HttpServletResponse response) {
        // 事务记录在用例里已被 GETDEL 消费；cookie 同样一次性，先清再处理（失败也不留）
        cookies.clearStateCookie(response);
        OidcLoginCaseImpl.CallbackResult result;
        try {
            result = oidcCase.callback(code, params, stateCookie);
        } catch (ApiProblem problem) {
            redirect(response, loginError(problem));
            return;
        }
        if (result.session() != null) {
            cookies.setRefreshCookie(response, result.session().refreshToken(),
                    result.session().refreshExpiresInSeconds());
            cookies.setUserCookie(response, result.session());
        }
        redirect(response, result.redirectTo());
    }

    @PostMapping("/{code}/link")
    public OidcAuthorizeResponseDTO link(@PathVariable String code, HttpServletResponse response) {
        OidcLoginCaseImpl.AuthorizeResult result = oidcCase.link(code);
        cookies.setStateCookie(response, result.state());
        return new OidcAuthorizeResponseDTO(result.authorizeUrl());
    }

    /**
     * 浏览器顶层导航的失败一律落回登录页（§6.1 第 2 条）；错误码只取服务端常量，不含 IdP 原文。
     */
    private static String loginError(ApiProblem problem) {
        return "/login?oidcError=" + problem.code();
    }

    /**
     * 不用 sendRedirect：容器会把站内相对路径补成后端自己的 host（经 /api/backend 代理时是 127.0.0.1:8080），
     * 浏览器就跳出站点了。相对 Location 由浏览器按代理 origin 解析。
     */
    private static void redirect(HttpServletResponse response, String location) {
        response.setStatus(HttpServletResponse.SC_FOUND);
        response.setHeader("Location", location);
    }
}
