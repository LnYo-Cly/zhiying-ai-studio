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
                    // SaIgnore 只对注解校验生效；自定义 auth lambda 必须自己放行，
                    // 否则 @SaIgnore 端点（如签名资产内容）仍会被 checkLogin 拦截。
                    if (handle instanceof org.springframework.web.method.HandlerMethod method
                            && method.hasMethodAnnotation(cn.dev33.satoken.annotation.SaIgnore.class)) {
                        return;
                    }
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
                        // OIDC（Y6-PR1 §3.1 第 3 条）：登录页列提供方、发起授权、接 IdP 回调都必须匿名可访问；
                        // link 故意不放行——它必须已登录才能绑定到当前账号
                        "/api/v1/auth/oidc/providers",
                        "/api/v1/auth/oidc/*/authorize",
                        "/api/v1/auth/oidc/*/callback",
                        "/api/v1/portal/summary",
                        "/api/v1/portal/works",
                        "/api/v1/portal/skills",
                        "/api/v1/portal/recentProjects",
                        // portal 公共资产投递（banner/作品封面经 <img> 加载，无法携带 Bearer token，须匿名放行）
                        "/api/v1/portal/assets/**",
                        // 项目资产内容经 <img> 加载，同样无法携带 Bearer；端点自身有
                        // HMAC 签名验证（owner 绑定 + 过期），签名即授权，与 portal 同一安全模型
                        "/api/v1/projects/*/assets/*/files/*/content",
                        "/api/v1/billing/payment/callback/**",
                        // 匿名 PV 上报：零个人数据，且在 RequestLogAspect 短路，不写请求日志
                        "/api/v1/public/telemetry/page-view",
                        "/actuator/health",
                        "/actuator/health/**",
                        "/error"
                );
    }
}
