package io.github.lnyocly.zhiying.trigger.http.studio.collab;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.studio.collab.CanvasCollabCase;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketExtension;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;

import java.net.InetSocketAddress;
import java.net.URI;
import java.security.Principal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 协作 WS 并发写回归：多虚拟线程同时向同一 WebSocketSession 发送 gen-done、presence 与 op 时，
 * 必须经单连接 ConcurrentWebSocketSessionDecorator 串行化，不得触发容器 TEXT_FULL_WRITING 重叠写。
 */
class CanvasCollabWebSocketHandlerTest {

    @Test
    void concurrentBroadcastsSerializeSingleWebSocketSend() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        CanvasCollabCase collab = new CanvasCollabCase(
                new NoopWorkspaces(), new NoopOpLog(), new OwnerProjects(), () -> "usr_a", mapper, 200, 60_000);
        try {
            CanvasCollabWebSocketHandler handler = new CanvasCollabWebSocketHandler(collab, mapper);
            StrictSingleWriterSocket socketA = new StrictSingleWriterSocket("sock_a", "prj_ws", "usr_a");
            StrictSingleWriterSocket socketB = new StrictSingleWriterSocket("sock_b", "prj_ws", "usr_b");
            handler.afterConnectionEstablished(socketA);
            handler.afterConnectionEstablished(socketB);

            int threads = 8;
            int iterations = 15;
            CountDownLatch start = new CountDownLatch(1);
            CountDownLatch done = new CountDownLatch(threads);
            try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
                for (int t = 0; t < threads; t++) {
                    int idx = t;
                    pool.execute(() -> {
                        try {
                            start.await(5, TimeUnit.SECONDS);
                            for (int i = 0; i < iterations; i++) {
                                if (idx % 2 == 0) {
                                    collab.notifyGenerationDone("prj_ws", "sub_" + idx + "_" + i, "succeeded");
                                } else {
                                    handler.handleTextMessage(socketB,
                                            new TextMessage("{\"type\":\"presence\",\"state\":{\"x\":" + i + "}}"));
                                }
                            }
                        } catch (Exception exception) {
                            throw new RuntimeException(exception);
                        } finally {
                            done.countDown();
                        }
                    });
                }
                start.countDown();
                assertTrue(done.await(15, TimeUnit.SECONDS), "concurrent senders should complete in time");
            }

            assertEquals(0, socketA.overlapErrors.get(), "WebSocketSession.sendMessage must never overlap");
            assertTrue(socketA.sentCount.get() >= 1 + (threads * iterations),
                    "expected snapshot + all broadcasts, got " + socketA.sentCount.get());

            handler.afterConnectionClosed(socketA, CloseStatus.NORMAL);
            handler.afterConnectionClosed(socketB, CloseStatus.NORMAL);
        } finally {
            collab.shutdown();
        }
    }

    @Test
    void closingHandshakeRejectedSocketWithoutSessionIdDoesNotThrow() {
        ObjectMapper mapper = new ObjectMapper();
        CanvasCollabCase collab = new CanvasCollabCase(
                new NoopWorkspaces(), new NoopOpLog(), new OwnerProjects(), () -> "usr_a", mapper, 200, 60_000);
        try {
            CanvasCollabWebSocketHandler handler = new CanvasCollabWebSocketHandler(collab, mapper);
            StrictSingleWriterSocket uninitialized = new StrictSingleWriterSocket("sock_bad", null, null);
            handler.afterConnectionEstablished(uninitialized);
            handler.afterConnectionClosed(uninitialized, CloseStatus.POLICY_VIOLATION);
            assertEquals(CloseStatus.POLICY_VIOLATION, uninitialized.closedWith);
        } finally {
            collab.shutdown();
        }
    }

    /** 模拟 Tomcat WsRemoteEndpointImplBase：若两线程同时进入 sendMessage，立即记录 TEXT_FULL_WRITING 冲突。 */
    private static final class StrictSingleWriterSocket implements WebSocketSession {
        private final String id;
        private final Map<String, Object> attributes = new ConcurrentHashMap<>();
        private final AtomicBoolean writing = new AtomicBoolean(false);
        final AtomicInteger overlapErrors = new AtomicInteger();
        final AtomicInteger sentCount = new AtomicInteger();
        private volatile boolean open = true;
        volatile CloseStatus closedWith;

        StrictSingleWriterSocket(String id, String projectId, String actorId) {
            this.id = id;
            if (projectId != null) attributes.put("projectId", projectId);
            if (actorId != null) attributes.put("actorId", actorId);
        }

        @Override
        public void sendMessage(WebSocketMessage<?> message) {
            if (!writing.compareAndSet(false, true)) {
                overlapErrors.incrementAndGet();
                throw new IllegalStateException("TEXT_FULL_WRITING");
            }
            try {
                Thread.sleep(1);
                sentCount.incrementAndGet();
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } finally {
                writing.set(false);
            }
        }

        @Override public String getId() { return id; }
        @Override public URI getUri() { return URI.create("ws://localhost/ws/collab"); }
        @Override public HttpHeaders getHandshakeHeaders() { return HttpHeaders.EMPTY; }
        @Override public Map<String, Object> getAttributes() { return attributes; }
        @Override public Principal getPrincipal() { return null; }
        @Override public InetSocketAddress getLocalAddress() { return null; }
        @Override public InetSocketAddress getRemoteAddress() { return null; }
        @Override public String getAcceptedProtocol() { return null; }
        @Override public void setTextMessageSizeLimit(int messageSizeLimit) {}
        @Override public int getTextMessageSizeLimit() { return 1024 * 1024; }
        @Override public void setBinaryMessageSizeLimit(int messageSizeLimit) {}
        @Override public int getBinaryMessageSizeLimit() { return 1024 * 1024; }
        @Override public List<WebSocketExtension> getExtensions() { return List.of(); }
        @Override public boolean isOpen() { return open; }
        @Override public void close() { open = false; }
        @Override public void close(CloseStatus status) { open = false; closedWith = status; }
    }

    private static final class OwnerProjects implements ProjectRepository {
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }
        public ProjectEntity findOwned(String id, String ownerUserId) { return null; }
        public int insert(ProjectEntity project) { return 1; }
        public int updateOwned(ProjectEntity project) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
        public String findRole(String projectId, String userId) { return ROLE_OWNER; }
    }

    private static final class NoopWorkspaces implements ProjectWorkspaceRepository {
        public ProjectWorkspaceEntity find(String projectId) { return null; }
        public int insert(ProjectWorkspaceEntity workspace) { return 1; }
        public int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy) { return 1; }
        public Long findRevision(String projectId) { return 0L; }
        public LastEditor findLastEditor(String projectId) { return null; }
        public WorkspaceSnapshot findSnapshot(String projectId) { return null; }
        public int flushDocument(String projectId, long expectedRevision, String documentJson, long lastAppliedSeq, Instant updatedAt, String updatedBy) { return 1; }
    }

    private static final class NoopOpLog implements CollabOpLogRepository {
        public int appendBatch(String workspaceId, long fromSeq, String actorId, List<String> opJsons) { return opJsons.size(); }
        public List<OpLogEntry> listSince(String workspaceId, long afterSeq, int limit) { return List.of(); }
        public long countSince(String workspaceId, long afterSeq) { return 0; }
    }
}
