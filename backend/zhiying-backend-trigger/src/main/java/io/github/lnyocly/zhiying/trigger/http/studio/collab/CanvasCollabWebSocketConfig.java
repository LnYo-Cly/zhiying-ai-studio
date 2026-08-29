package io.github.lnyocly.zhiying.trigger.http.studio.collab;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

/**
 * 协作 WS 注册（P1）：/ws/v1/projects/{projectId}/canvas?token=...。
 * 鉴权在握手拦截器（token + 项目成员角色），不经 Sa-Token 的 HTTP 拦截链
 * （/ws/** 不在 /api/v1/** 前缀下，天然不在拦截范围）。
 */
@Configuration
@EnableWebSocket
public class CanvasCollabWebSocketConfig implements WebSocketConfigurer {

    private final CanvasCollabWebSocketHandler handler;
    private final CanvasCollabHandshakeInterceptor handshake;

    public CanvasCollabWebSocketConfig(CanvasCollabWebSocketHandler handler,
                                       CanvasCollabHandshakeInterceptor handshake) {
        this.handler = handler;
        this.handshake = handshake;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/ws/v1/projects/{projectId}/canvas")
                .addInterceptors(handshake)
                .setAllowedOrigins("*"); // 同源经 Next 代理；token 是真鉴权，origin 不是
    }
}
