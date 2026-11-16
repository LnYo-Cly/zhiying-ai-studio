package io.github.lnyocly.zhiying.trigger.http.identity;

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

import java.io.IOException;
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
                          HttpServletResponse response) throws IOException {
        OidcLoginCaseImpl.AuthorizeResult result = oidcCase.authorize(code, returnTo);
        cookies.setStateCookie(response, result.state());
        response.sendRedirect(result.authorizeUrl());
    }

    @GetMapping("/{code}/callback")
    public void callback(@PathVariable String code,
                         OidcCallbackRequestDTO params,
                         @CookieValue(name = AuthCookieWriter.OIDC_STATE_COOKIE, required = false) String stateCookie,
                         HttpServletResponse response) throws IOException {
        // 事务记录在用例里已被 GETDEL 消费；cookie 同样一次性，先清再处理（失败也不留）
        cookies.clearStateCookie(response);
        OidcLoginCaseImpl.CallbackResult result = oidcCase.callback(code, params, stateCookie);
        if (result.session() != null) {
            cookies.setRefreshCookie(response, result.session().refreshToken(),
                    result.session().refreshExpiresInSeconds());
            cookies.setUserCookie(response, result.session());
        }
        response.sendRedirect(result.redirectTo());
    }

    @PostMapping("/{code}/link")
    public OidcAuthorizeResponseDTO link(@PathVariable String code, HttpServletResponse response) {
        OidcLoginCaseImpl.AuthorizeResult result = oidcCase.link(code);
        cookies.setStateCookie(response, result.state());
        return new OidcAuthorizeResponseDTO(result.authorizeUrl());
    }
}
