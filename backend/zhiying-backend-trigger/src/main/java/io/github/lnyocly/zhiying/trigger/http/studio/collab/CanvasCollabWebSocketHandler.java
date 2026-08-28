package io.github.lnyocly.zhiying.trigger.http.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.studio.collab.CanvasCollabCase;
import io.github.lnyocly.zhiying.cases.studio.collab.CollabSession;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 协作 WS 端点（P1）：信封解析 + 会话适配 + 速率限制。
 * 单连接令牌桶（窗口计数）：op/presence 洪水直接断开，防滥用（信任边界）。
 */
@Component
public class CanvasCollabWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(CanvasCollabWebSocketHandler.class);

    /** 单消息上限（1MiB：content 全量 patch 需要余量，文档本体 ≤2MiB）与每秒消息数上限。 */
    private static final int MAX_MESSAGE_BYTES = 1024 * 1024;
    private static final int MAX_MESSAGES_PER_SECOND = 60;

    private final CanvasCollabCase collab;
    private final ObjectMapper mapper;
    private final Map<String, RateLimiter> limiters = new ConcurrentHashMap<>();
    private final AtomicLong connectionCounter = new AtomicLong();

    public CanvasCollabWebSocketHandler(CanvasCollabCase collab, ObjectMapper mapper) {
        this.collab = collab;
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession socket) {
        String projectId = attribute(socket, "projectId");
        String actorId = attribute(socket, "actorId");
        if (projectId == null || actorId == null) {
            closeQuietly(socket, CloseStatus.POLICY_VIOLATION);
            return;
        }
        String sessionId = "ws_" + connectionCounter.incrementAndGet();
        socket.getAttributes().put("collabSessionId", sessionId);
        limiters.put(sessionId, new RateLimiter());
        try {
            collab.join(projectId, new SocketSession(sessionId, actorId, socket));
        } catch (Exception exception) {
            log.info("collab join rejected for {} on {}", actorId, projectId);
            closeQuietly(socket, CloseStatus.NOT_ACCEPTABLE);
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession socket, TextMessage message) {
        if (message.getPayloadLength() > MAX_MESSAGE_BYTES) {
            closeQuietly(socket, CloseStatus.TOO_BIG_TO_PROCESS);
            return;
        }
        String sessionId = (String) socket.getAttributes().get("collabSessionId");
        RateLimiter limiter = limiters.get(sessionId);
        if (limiter != null && !limiter.allow()) {
            closeQuietly(socket, CloseStatus.POLICY_VIOLATION);
            return;
        }
        String projectId = attribute(socket, "projectId");
        String actorId = attribute(socket, "actorId");
        if (projectId == null || actorId == null) {
            return;
        }
        JsonNode envelope;
        try {
            envelope = mapper.readTree(message.getPayload());
        } catch (Exception exception) {
            return; // 畸形消息直接忽略
        }
        String type = envelope.path("type").asText("");
        switch (type) {
            case "op" -> {
                List<JsonNode> ops = new ArrayList<>();
                for (JsonNode op : envelope.path("ops")) {
                    ops.add(op);
                }
                if (!ops.isEmpty()) {
                    collab.handleOps(projectId, new SocketSession(sessionId, actorId, socket),
                            envelope.path("clientSeq").asLong(0), ops);
                }
            }
            case "sync" -> collab.handleSync(projectId, new SocketSession(sessionId, actorId, socket),
                    envelope.path("lastSeq").asLong(0));
            case "presence" -> collab.handlePresence(projectId, new SocketSession(sessionId, actorId, socket),
                    envelope.path("state"));
            default -> {
                // 未知类型忽略（协议向前兼容）
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession socket, CloseStatus status) {
        String sessionId = (String) socket.getAttributes().get("collabSessionId");
        String projectId = attribute(socket, "projectId");
        limiters.remove(sessionId);
        if (projectId != null && sessionId != null) {
            collab.leave(projectId, sessionId);
        }
    }

    private static String attribute(WebSocketSession socket, String key) {
        Object value = socket.getAttributes().get(key);
        return value instanceof String text ? text : null;
    }

    private static void closeQuietly(WebSocketSession socket, CloseStatus status) {
        try {
            socket.close(status);
        } catch (Exception ignored) {
            // close 失败忽略
        }
    }

    /** 简单滑动窗口：1 秒桶内计数。 */
    static final class RateLimiter {
        private long windowStart;
        private int count;

        synchronized boolean allow() {
            long now = System.currentTimeMillis();
            if (now - windowStart >= 1_000) {
                windowStart = now;
                count = 0;
            }
            return ++count <= MAX_MESSAGES_PER_SECOND;
        }
    }

    private record SocketSession(String sessionId, String actorId, WebSocketSession socket) implements CollabSession {

        @Override
        public void send(String json) {
            try {
                socket.sendMessage(new TextMessage(json));
            } catch (Exception exception) {
                // 发送失败（连接半死）由容器回调 afterConnectionClosed 收尾
            }
        }
    }
}
