package io.github.lnyocly.zhiying.trigger.mcp;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.modelcontextprotocol.json.jackson2.JacksonMcpJsonMapper;
import io.modelcontextprotocol.server.McpServer;
import io.modelcontextprotocol.server.McpStatelessSyncServer;
import io.modelcontextprotocol.server.transport.WebMvcStatelessServerTransport;
import io.modelcontextprotocol.spec.McpSchema;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.ServerResponse;

/**
 * MCP server 装配（P9 Step1）：官方 SDK 的 streamable HTTP transport 挂在
 * {@code /api/v1/mcp} 下，复用 Sa-Token 拦截器完成与 Web 完全同一套鉴权
 * （{@code Authorization: Bearer <accessToken>}，token 由既有 /api/v1/auth/login 签发）。
 *
 * <p><b>SDK 选型记录</b>：io.modelcontextprotocol.sdk:mcp-spring-webmvc + mcp-json-jackson2，
 * pin 0.18.3（2026-06-10 发布，非浮动版本）；JSON 走 Spring 注入的 Jackson2 ObjectMapper。
 *
 * <p><b>transport 选型记录</b>：带会话的 {@code WebMvcStreamableServerTransportProvider}
 * 对 POST 走 servlet async 处理，Tomcat 异步 re-dispatch 时 Sa-Token 的
 * ThreadLocal 二级上下文（SaTokenContextFilterForJakartaServlet 只在 REQUEST
 * dispatch 填充）不可用，拦截器里的 {@code StpUtil.checkLogin()} 会抛
 * {@code SaTokenContextException}——即任务预设的「SDK 与安全链冲突」场景。
 * v1 工具全是同步请求-响应，不需要 SSE 服务端推送或会话状态，故选
 * {@link WebMvcStatelessServerTransport}：handlePost 在请求线程
 * {@code Mono.block()} 直出 JSON，Sa-Token 上下文与 Web 请求完全同形。
 */
@Configuration
public class McpServerConfig {

    /** 端点路径：放在 /api/v1/** 之下使 SaTokenSecurityConfig 的 checkLogin 自然生效，不另开安全面。 */
    public static final String MCP_ENDPOINT = "/api/v1/mcp";

    @Bean
    public WebMvcStatelessServerTransport mcpTransport(ObjectMapper objectMapper) {
        return WebMvcStatelessServerTransport.builder()
                .jsonMapper(new JacksonMcpJsonMapper(objectMapper))
                .messageEndpoint(MCP_ENDPOINT)
                .build();
    }

    /** Spring MVC RouterFunctionMapping 自动探测所有 RouterFunction bean，无需额外注册。 */
    @Bean
    public RouterFunction<ServerResponse> mcpRouterFunction(WebMvcStatelessServerTransport transport) {
        return transport.getRouterFunction();
    }

    @Bean(destroyMethod = "closeGracefully")
    public McpStatelessSyncServer mcpSyncServer(WebMvcStatelessServerTransport transport,
                                              McpToolRegistry tools) {
        return McpServer.sync(transport)
                .serverInfo("zhiying-mcp", "1.0.0")
                .instructions("知影工作室 MCP 面（v1）：project/workspace/asset/generation 只读查询 "
                        + "+ 受控写（canvas.createNode / generation.queue）；"
                        + "鉴权、额度、计费与 Web 完全同一套。")
                .capabilities(McpSchema.ServerCapabilities.builder().tools(true).build())
                // 防御性锁定：即使 SDK 内部改为异步调度，工具处理器也必须留在
                // 承载 Sa-Token ThreadLocal 的线程上执行
                .immediateExecution(true)
                .tools(tools.specifications())
                .build();
    }
}
