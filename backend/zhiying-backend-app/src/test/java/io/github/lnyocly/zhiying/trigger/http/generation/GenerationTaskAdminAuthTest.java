package io.github.lnyocly.zhiying.trigger.http.generation;

import cn.dev33.satoken.SaManager;
import cn.dev33.satoken.config.SaTokenConfig;
import cn.dev33.satoken.context.SaTokenContextForThreadLocal;
import cn.dev33.satoken.context.mock.SaRequestForMock;
import cn.dev33.satoken.context.mock.SaResponseForMock;
import cn.dev33.satoken.context.mock.SaStorageForMock;
import cn.dev33.satoken.context.mock.SaTokenContextMockUtil;
import cn.dev33.satoken.dao.SaTokenDaoDefaultImpl;
import cn.dev33.satoken.exception.NotLoginException;
import cn.dev33.satoken.exception.NotRoleException;
import cn.dev33.satoken.fun.strategy.SaRouteMatchFunction;
import cn.dev33.satoken.spring.pathmatch.SaPathPatternParserUtil;
import cn.dev33.satoken.stp.StpInterface;
import cn.dev33.satoken.stp.StpUtil;
import cn.dev33.satoken.strategy.SaStrategy;
import io.github.lnyocly.zhiying.infrastructure.identity.security.SaTokenSecurityConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Admin generation-task route protection through the real Sa-Token security chain:
 * the new dead-letters/replay paths live under /api/v1/admin/**, so an anonymous
 * caller is rejected by checkLogin and an ordinary logged-in user by
 * checkRoleOr(admin, staff); admin and staff pass. Roles follow the production
 * StpInterfaceImpl mapping (identity_user.role).
 */
class GenerationTaskAdminAuthTest {

    private static final String DEAD_LETTERS = "/api/v1/admin/generation-tasks/dead-letters";
    private static final String REPLAY = "/api/v1/admin/generation-tasks/gen_x/replay";

    private HandlerInterceptor adminChain;
    private SaRouteMatchFunction previousRouteMatcher;

    @BeforeEach
    void setUp() {
        SaTokenConfig config = new SaTokenConfig();
        config.setTokenName("Authorization");
        config.setTokenPrefix("Bearer");
        config.setTimeout(900);
        config.setIsConcurrent(true);
        config.setIsShare(false);
        config.setTokenStyle("random-64");
        config.setIsLog(false);
        SaManager.setConfig(config);
        SaManager.setSaTokenDao(new SaTokenDaoDefaultImpl());
        SaManager.setSaTokenContext(new SaTokenContextForThreadLocal());
        previousRouteMatcher = SaStrategy.instance.routeMatcher;
        SaStrategy.instance.routeMatcher = SaPathPatternParserUtil::match;
        SaManager.setStpInterface(new StpInterface() {
            @Override
            public List<String> getPermissionList(Object loginId, String loginType) {
                return List.of();
            }

            @Override
            public List<String> getRoleList(Object loginId, String loginType) {
                return switch (String.valueOf(loginId)) {
                    case "admin-1" -> List.of("admin");
                    case "staff-1" -> List.of("staff");
                    default -> List.of("user");
                };
            }
        });
        ExposedRegistry registry = new ExposedRegistry();
        new SaTokenSecurityConfig().addInterceptors(registry);
        adminChain = registry.captured();
    }

    @AfterEach
    void tearDown() {
        SaStrategy.instance.routeMatcher = previousRouteMatcher;
        SaTokenContextMockUtil.clearContext();
    }

    @Test
    void anonymousIsRejectedOnNewAdminPaths() {
        assertThrows(NotLoginException.class, () -> preHandle(DEAD_LETTERS, null));
        assertThrows(NotLoginException.class, () -> preHandle(REPLAY, null));
    }

    @Test
    void ordinaryUserIsDeniedOnNewAdminPaths() {
        String token = loginAs("user-1");

        assertThrows(NotRoleException.class, () -> preHandle(DEAD_LETTERS, token));
        assertThrows(NotRoleException.class, () -> preHandle(REPLAY, token));
    }

    @Test
    void adminAndStaffPassOnNewAdminPaths() throws Exception {
        String admin = loginAs("admin-1");
        String staff = loginAs("staff-1");

        assertTrue(preHandle(DEAD_LETTERS, admin));
        assertTrue(preHandle(REPLAY, admin));
        assertTrue(preHandle(DEAD_LETTERS, staff));
        assertTrue(preHandle(REPLAY, staff));
    }

    private static final class ExposedRegistry extends InterceptorRegistry {
        private HandlerInterceptor captured;

        @Override
        public org.springframework.web.servlet.config.annotation.InterceptorRegistration addInterceptor(
                HandlerInterceptor interceptor) {
            this.captured = interceptor;
            return super.addInterceptor(interceptor);
        }

        HandlerInterceptor captured() {
            return captured;
        }
    }

    private static String loginAs(String loginId) {
        return SaTokenContextMockUtil.setMockContext(() -> {
            StpUtil.login(loginId);
            return StpUtil.getTokenValue();
        });
    }

    private boolean preHandle(String requestPath, String token) throws Exception {
        SaRequestForMock request = new SaRequestForMock();
        request.requestPath = requestPath;
        if (token != null) {
            request.headerMap.put("Authorization", "Bearer " + token);
        }
        SaManager.getSaTokenContext().setContext(request, new SaResponseForMock(), new SaStorageForMock());
        try {
            return adminChain.preHandle(new MockHttpServletRequest(), new MockHttpServletResponse(), new Object());
        } finally {
            SaTokenContextMockUtil.clearContext();
        }
    }
}
