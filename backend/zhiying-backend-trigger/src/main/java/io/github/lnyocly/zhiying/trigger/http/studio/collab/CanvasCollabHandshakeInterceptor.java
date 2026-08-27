package io.github.lnyocly.zhiying.trigger.http.studio.collab;

import cn.dev33.satoken.stp.StpUtil;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.util.Map;

/**
 * 协作 WS 握手鉴权：query token（浏览器 WS API 不能自定义 header）+ 项目成员角色。
 * viewer 在握手期即拒绝（403 关闭），房间内不再做角色复核（成员变更的踢出走 P2）。
 */
@Component
public class CanvasCollabHandshakeInterceptor implements HandshakeInterceptor {

    private final io.github.lnyocly.zhiying.cases.studio.collab.CanvasCollabCase collab;

    public CanvasCollabHandshakeInterceptor(io.github.lnyocly.zhiying.cases.studio.collab.CanvasCollabCase collab) {
        this.collab = collab;
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler wsHandler, Map<String, Object> attributes) {
        if (!(request instanceof ServletServerHttpRequest servletRequest)) {
            return false;
        }
        String token = servletRequest.getServletRequest().getParameter("token");
        if (token == null || token.isBlank()) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }
        Object loginId;
        try {
            // StpUtil.getLoginIdByToken 不依赖当前请求上下文（不查 cookie/header）
            loginId = StpUtil.getLoginIdByToken(token);
        } catch (Exception exception) {
            loginId = null;
        }
        if (loginId == null) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }
        String actorId = String.valueOf(loginId);
        String projectId = extractProjectId(request.getURI().getPath());
        if (projectId == null) {
            response.setStatusCode(HttpStatus.NOT_FOUND);
            return false;
        }
        if (!collab.canJoin(projectId, actorId)) {
            response.setStatusCode(HttpStatus.FORBIDDEN);
            return false;
        }
        attributes.put("actorId", actorId);
        attributes.put("projectId", projectId);
        return true;
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler wsHandler, Exception exception) {
        // no-op
    }

    /** 路径形如 /ws/v1/projects/{projectId}/canvas。 */
    static String extractProjectId(String path) {
        String marker = "/ws/v1/projects/";
        int start = path.indexOf(marker);
        if (start < 0) {
            return null;
        }
        String rest = path.substring(start + marker.length());
        int end = rest.indexOf("/canvas");
        if (end <= 0) {
            return null;
        }
        return rest.substring(0, end);
    }
}
