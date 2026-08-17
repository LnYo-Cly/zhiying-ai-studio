package io.github.lnyocly.zhiying.infrastructure.identity.security;

import cn.dev33.satoken.interceptor.SaInterceptor;
import cn.dev33.satoken.router.SaRouter;
import cn.dev33.satoken.stp.StpUtil;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class SaTokenSecurityConfig implements WebMvcConfigurer {

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new SaInterceptor(handle -> {
                    StpUtil.checkLogin();
                    // Admin端仅内部团队使用：staff/admin 可访问，普通用户被拒
                    SaRouter.match("/api/v1/admin/**", r -> StpUtil.checkRoleOr("admin", "staff"));
                }))
                .addPathPatterns("/api/v1/**")
                .excludePathPatterns(
                        "/api/v1/auth/register",
                        "/api/v1/auth/verify-email",
                        "/api/v1/auth/login",
                        "/api/v1/auth/forgot-password",
                        "/api/v1/auth/reset-password",
                        "/api/v1/auth/refresh",
                        // logout 由 zhiying_rt cookie 自证并撤销会话，幂等，不要求 Bearer
                        "/api/v1/auth/logout",
                        "/api/v1/portal/summary",
                        "/api/v1/portal/works",
                        "/api/v1/portal/skills",
                        "/api/v1/portal/recentProjects",
                        // portal 公共资产投递（banner/作品封面经 <img> 加载，无法携带 Bearer token，须匿名放行）
                        "/api/v1/portal/assets/**",
                        "/api/v1/billing/payment/callback/**",
                        "/actuator/health",
                        "/actuator/health/**",
                        "/error"
                );
    }
}
