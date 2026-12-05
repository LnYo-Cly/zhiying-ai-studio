package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** P1-5：生成终态事件（gen-done）——join 建房 → notify → 全员收到一次性事件（不落 log）。 */
class CanvasCollabCaseTest {

    private static final String PROJECT = "prj_gd";

    @Test
    void generationDoneEventBroadcastsToRoomMembers() {
        List<String> received = new ArrayList<>();
        RecordingSession member = new RecordingSession("s1", "usr_b", received);
        CanvasCollabCase collab = newCollabCase();
        collab.join(PROJECT, member);

        collab.notifyGenerationDone(PROJECT, "sub_123", "succeeded");

        // snapshot（join 首包）+ gen-done 事件
        assertTrue(received.size() >= 2, "messages: " + received);
        String event = received.get(received.size() - 1);
        assertTrue(event.contains("\"type\":\"gen-done\""), event);
        assertTrue(event.contains("sub_123") && event.contains("succeeded"), event);
    }

    @Test
    void notifyWithoutRoomIsSilentNoOp() {
        CanvasCollabCase collab = newCollabCase();
        collab.notifyGenerationDone("prj_empty", "sub_x", "failed"); // 不抛即过
    }

    /**
     * B-WS-01 回归：冷启动房间（无存量快照）的 flush 文档必须携带 REST envelope
     * （顶层 schemaVersion + workflow/worldbook 内 schemaVersion:1/projectId），
     * 否则 GET /workspace 永久 500 workspace_corrupt。
     */
    @Test
    void flushedDocumentCarriesRestEnvelope() throws Exception {
        FakeWorkspaces workspaces = new FakeWorkspaces();
        CanvasCollabCase collab = newCollabCase(workspaces);
        RecordingSession member = new RecordingSession("s1", "usr_a", new ArrayList<>());
        collab.join(PROJECT, member);
        collab.handleOps(PROJECT, member, 1, List.of(titleOp())); // 脏房间才会 flush（干净房间不写）

        collab.leave(PROJECT, "s1"); // 空房立即 flush（同步路径）

        String json = workspaces.flushed;
        assertTrue(json != null && !json.isBlank(), "expected a flushed document");
        ObjectMapper mapper = new ObjectMapper();
        var doc = mapper.readTree(json);
        assertEquals("workspace-document.v1", doc.path("schemaVersion").asText());
        for (String key : List.of("workflow", "worldbook")) {
            assertEquals(1, doc.path(key).path("schemaVersion").asInt(), key + " schemaVersion");
            assertEquals(PROJECT, doc.path(key).path("projectId").asText(), key + " projectId");
        }
    }

    /**
     * F-FE-5 回归：冷启动房间的 join 快照必须携带完整最小文档形状——
     * workflow.nodes/edges、worldbook.entries/hardRules 至少为空数组。
     * 缺字段时前端 migrateWorkflowCanvasLayout 对 undefined.nodes.map 崩页。
     */
    @Test
    void joinSnapshotCarriesCompleteDocumentShape() throws Exception {
        CanvasCollabCase collab = newCollabCase(new FakeWorkspaces());
        RecordingSession member = new RecordingSession("s1", "usr_a", new ArrayList<>());
        collab.join(PROJECT, member);

        var snapshot = new ObjectMapper().readTree(member.received().get(0));
        var workflow = snapshot.path("workflow");
        assertTrue(workflow.path("nodes").isArray(), "workflow.nodes must be an array");
        assertTrue(workflow.path("edges").isArray(), "workflow.edges must be an array");
        var worldbook = snapshot.path("worldbook");
        assertTrue(worldbook.path("entries").isArray(), "worldbook.entries must be an array");
        assertTrue(worldbook.path("hardRules").isArray(), "worldbook.hardRules must be an array");
    }

    /** 存量裸行（本 bug 已污染的数据）load 补齐 envelope 后 flush 自愈。 */
    @Test
    void flushedDocumentRepairsLegacyBareRow() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        var bare = mapper.createObjectNode();
        bare.putObject("workflow").putArray("nodes");
        bare.putObject("worldbook");
        FakeWorkspaces workspaces = new FakeWorkspaces();
        workspaces.snapshot = new ProjectWorkspaceRepository.WorkspaceSnapshot(1L, 7L, bare.toString());
        CanvasCollabCase collab = newCollabCase(workspaces);
        RecordingSession member = new RecordingSession("s1", "usr_a", new ArrayList<>());
        collab.join(PROJECT, member);
        collab.handleOps(PROJECT, member, 1, List.of(titleOp())); // 脏房间才会 flush

        collab.leave(PROJECT, "s1");

        var doc = mapper.readTree(workspaces.flushed);
        assertEquals("workspace-document.v1", doc.path("schemaVersion").asText());
        assertEquals(PROJECT, doc.path("workflow").path("projectId").asText());
        assertEquals(1, doc.path("workflow").path("schemaVersion").asInt());
    }

    private CanvasCollabCase newCollabCase() {
        return newCollabCase(new FakeWorkspaces());
    }

    private CanvasCollabCase newCollabCase(FakeWorkspaces workspaces) {
        ObjectMapper mapper = new ObjectMapper();
        return new CanvasCollabCase(
                workspaces, new NoopOpLog(), new FakeProjects(), () -> "usr_a", mapper, 200, 60_000);
    }

    private JsonNode titleOp() throws Exception {
        return new ObjectMapper().readTree("{\"op\":\"doc-patch\",\"field\":\"title\",\"value\":\"w5\"}");
    }

    /** 干净房间（join 后无 op）不写库：空 flush 抬 revision 会让并发 REST PUT 误判冲突。 */
    @Test
    void cleanRoomDoesNotFlush() {
        FakeWorkspaces workspaces = new FakeWorkspaces();
        CanvasCollabCase collab = newCollabCase(workspaces);
        collab.join(PROJECT, new RecordingSession("s1", "usr_a", new ArrayList<>()));

        collab.leave(PROJECT, "s1");

        assertEquals(0, workspaces.flushCalls, "a room with no ops must not rewrite the row");
        assertTrue(workspaces.flushed == null, "clean room must not flush a document");
    }

    // ---- P9 MCP 受控写：服务端 op 通道 ----

    /**
     * 无在线会话时 applyServerOps 走同一 op_log→apply 管道后立即 flush+拆房：
     * REST workspace.get 立刻可见，不留游离脏房间。
     */
    @Test
    void serverOpsWithoutLiveSessionsFlushImmediately() throws Exception {
        FakeWorkspaces workspaces = new FakeWorkspaces();
        CanvasCollabCase collab = newCollabCase(workspaces);
        ObjectMapper mapper = new ObjectMapper();
        JsonNode op = mapper.readTree(
                "{\"op\":\"node-create\",\"node\":{\"id\":\"n_mcp\",\"kind\":\"text\",\"title\":\"MCP\"}}");

        long seq = collab.applyServerOps(PROJECT, List.of(op));

        assertTrue(seq >= 1, "seq should advance");
        assertTrue(workspaces.flushed != null && workspaces.flushed.contains("n_mcp"),
                "空房写应已落 document：" + workspaces.flushed);
        // 文档仍带 REST envelope
        assertEquals(PROJECT, mapper.readTree(workspaces.flushed).path("workflow").path("projectId").asText());
    }

    /** 不可见项目（非成员）→ 404 语义 ApiProblem，不建房不落库。 */
    @Test
    void serverOpsOnInvisibleProjectRejected() {
        FakeProjects projects = new FakeProjects();
        projects.role = null;
        CanvasCollabCase collab = new CanvasCollabCase(
                new FakeWorkspaces(), new NoopOpLog(), projects, () -> "usr_x", new ObjectMapper(), 200, 60_000);
        JsonNode op = new ObjectMapper().createObjectNode().put("op", "node-create");

        var exception = org.junit.jupiter.api.Assertions.assertThrows(
                io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                () -> collab.applyServerOps("prj_invisible", List.of(op)));
        assertEquals("project_not_found", exception.code());
    }

    /** viewer 角色 → 403，与 WS join 门槛一致。 */
    @Test
    void serverOpsViewerRoleRejected() {
        FakeProjects projects = new FakeProjects();
        projects.role = io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository.ROLE_VIEWER;
        CanvasCollabCase collab = new CanvasCollabCase(
                new FakeWorkspaces(), new NoopOpLog(), projects, () -> "usr_v", new ObjectMapper(), 200, 60_000);
        JsonNode op = new ObjectMapper().createObjectNode().put("op", "node-create");

        var exception = org.junit.jupiter.api.Assertions.assertThrows(
                io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                () -> collab.applyServerOps("prj_view", List.of(op)));
        assertEquals("project_forbidden", exception.code());
    }

    /** 在线房间走防抖 flush，且在线成员收到 ops 广播（actor=当前登录用户）。 */
    @Test
    void serverOpsBroadcastToLiveRoomMembers() throws Exception {
        FakeWorkspaces workspaces = new FakeWorkspaces();
        CanvasCollabCase collab = newCollabCase(workspaces);
        List<String> received = new ArrayList<>();
        collab.join(PROJECT, new RecordingSession("s_live", "usr_b", received));

        ObjectMapper mapper = new ObjectMapper();
        JsonNode op = mapper.readTree(
                "{\"op\":\"node-create\",\"node\":{\"id\":\"n_live\",\"kind\":\"text\"}}");
        collab.applyServerOps(PROJECT, List.of(op));

        String last = received.get(received.size() - 1);
        assertTrue(last.contains("\"type\":\"ops\"") && last.contains("n_live")
                && last.contains("usr_a"), last);
    }

    // ---- Agent 读工具：WorkspaceDocumentPort ----

    /** 活房间里尚未 flush 的 op 必须被 Agent 读到（2s 防抖窗口内用户刚改的内容）。 */
    @Test
    void readDocumentSeesUnflushedLiveRoomOps() throws Exception {
        FakeWorkspaces workspaces = new FakeWorkspaces();
        CanvasCollabCase collab = newCollabCase(workspaces);
        RecordingSession member = new RecordingSession("s1", "usr_a", new ArrayList<>());
        collab.join(PROJECT, member);
        collab.handleOps(PROJECT, member, 1, List.of(titleOp()));

        String json = collab.readDocument(PROJECT, "usr_a").orElseThrow().json();

        assertEquals(0, workspaces.flushCalls, "read must not wait for or trigger a flush");
        assertTrue(json.contains("w5"), json);
    }

    /** 无房间时按行快照重建；只读不写库。 */
    @Test
    void readDocumentWithoutRoomLoadsSnapshot() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        var doc = mapper.createObjectNode();
        doc.putObject("workflow").putArray("nodes").addObject().put("id", "n_saved");
        FakeWorkspaces workspaces = new FakeWorkspaces();
        workspaces.snapshot = new ProjectWorkspaceRepository.WorkspaceSnapshot(3L, 0L, doc.toString());
        CanvasCollabCase collab = newCollabCase(workspaces);

        String json = collab.readDocument(PROJECT, "usr_a").orElseThrow().json();

        assertTrue(json.contains("n_saved"), json);
        assertEquals(0, workspaces.flushCalls);
    }

    /** 成员可见但从未保存过（无行、无房间、无 op）：标为未保存，不能伪装成一张空画布。 */
    @Test
    void readDocumentForNeverSavedProjectIsUnsaved() {
        CanvasCollabCase collab = newCollabCase(new FakeWorkspaces());

        assertFalse(collab.readDocument(PROJECT, "usr_a").orElseThrow().saved());
    }

    /** 非成员读不到正文（与「项目不存在」不可区分）。 */
    @Test
    void readDocumentForNonMemberIsEmpty() {
        FakeProjects projects = new FakeProjects();
        projects.role = null;
        CanvasCollabCase collab = new CanvasCollabCase(
                new FakeWorkspaces(), new NoopOpLog(), projects, () -> "usr_x", new ObjectMapper(), 200, 60_000);

        assertTrue(collab.readDocument(PROJECT, "usr_x").isEmpty());
    }

    /** op_rejected 异常消息含引号/换行/反斜杠时，必须经 ObjectMapper 正确转义，不能拼出非法 JSON。 */
    @Test
    void rejectedMessageWithSpecialCharactersProducesValidJson() throws Exception {
        CanvasCollabCase collab = newCollabCase();
        try {
            List<String> received = new ArrayList<>();
            RecordingSession member = new RecordingSession("s1", "usr_a", received);
            collab.join(PROJECT, member);

            ObjectMapper mapper = new ObjectMapper();
            JsonNode badOp = mapper.createObjectNode().put("op", "unknown\"op\\line\nbreak");
            collab.handleOps(PROJECT, member, 1, List.of(badOp));

            JsonNode parsed = mapper.readTree(received.get(received.size() - 1));
            assertEquals("rejected", parsed.path("type").asText());
            assertEquals("op_rejected", parsed.path("code").asText());
            assertTrue(parsed.path("message").asText().contains("unknown\"op\\line\nbreak"), parsed.toString());
        } finally {
            collab.shutdown();
        }
    }

    /** 空房驱逐完成后必须移除房间并清理 evictTasks 条目，不得永久残留已完成的 ScheduledFuture。 */
    @Test
    void idleEvictionRemovesRoomAndClearsEvictTaskEntry() throws Exception {
        CanvasCollabCase collab = new CanvasCollabCase(
                new FakeWorkspaces(), new NoopOpLog(), new FakeProjects(), () -> "usr_a", new ObjectMapper(), 200, 20);
        try {
            collab.join(PROJECT, new RecordingSession("s1", "usr_a", new ArrayList<>()));
            assertEquals(1, collab.activeRoomCount());

            collab.leave(PROJECT, "s1");

            long deadline = System.currentTimeMillis() + 3_000;
            while (System.currentTimeMillis() < deadline
                    && (collab.activeRoomCount() > 0 || collab.pendingEvictionCount() > 0)) {
                Thread.sleep(15);
            }
            assertEquals(0, collab.activeRoomCount(), "idle room should be evicted");
            assertEquals(0, collab.pendingEvictionCount(), "evictTasks must not leak completed futures");
        } finally {
            collab.shutdown();
        }
    }

    /** 并发 join 与空房驱逐交错时，新加入会话必须落在注册表中的活房间，不得收到 room_closed。 */
    @Test
    void concurrentJoinDuringIdleEvictionNeverDetachesSession() throws Exception {
        CanvasCollabCase collab = new CanvasCollabCase(
                new FakeWorkspaces(), new NoopOpLog(), new FakeProjects(), () -> "usr_a", new ObjectMapper(), 200, 10);
        try {
            JsonNode op = titleOp();
            for (int i = 0; i < 40; i++) {
                String sessionId = "s_" + i;
                List<String> received = java.util.Collections.synchronizedList(new ArrayList<>());
                RecordingSession session = new RecordingSession(sessionId, "usr_a", received);
                collab.join(PROJECT, session);
                collab.leave(PROJECT, sessionId);
                Thread.sleep(10); // 刻意贴近 10ms 驱逐边界重入
                String rejoinId = "r_" + i;
                List<String> rejoinReceived = java.util.Collections.synchronizedList(new ArrayList<>());
                RecordingSession rejoined = new RecordingSession(rejoinId, "usr_a", rejoinReceived);
                collab.join(PROJECT, rejoined);
                collab.handleOps(PROJECT, rejoined, 1, List.of(op));
                assertFalse(rejoinReceived.stream().anyMatch(m -> m.contains("room_closed")),
                        "rejoined session must never hit detached room: " + rejoinReceived);
                collab.leave(PROJECT, rejoinId);
            }
        } finally {
            collab.shutdown();
        }
    }

    /** 慢 DB flush 执行期间，同房间的 handleOps / join / readDocument 不得被房间锁阻塞，且并发新 op 保持脏态不丢失。 */
    @Test
    void liveOpsJoinAndReadDoNotBlockDuringSlowFlush() throws Exception {
        CountDownLatch flushEntered = new CountDownLatch(1);
        CountDownLatch releaseFlush = new CountDownLatch(1);
        AtomicLong flushedSeq = new AtomicLong();
        FakeWorkspaces workspaces = new FakeWorkspaces() {
            @Override
            public int flushDocument(String projectId, long expectedRevision, String documentJson,
                                     long lastAppliedSeq, Instant updatedAt, String updatedBy) {
                if (flushCalls == 0) {
                    flushEntered.countDown();
                    try {
                        assertTrue(releaseFlush.await(5, TimeUnit.SECONDS), "flush release timed out");
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        throw new IllegalStateException(interrupted);
                    }
                }
                flushedSeq.set(lastAppliedSeq);
                return super.flushDocument(projectId, expectedRevision, documentJson, lastAppliedSeq, updatedAt, updatedBy);
            }
        };
        CanvasCollabCase collab = new CanvasCollabCase(
                workspaces, new NoopOpLog(), new FakeProjects(), () -> "usr_a", new ObjectMapper(), 200, 60_000);
        try {
            List<String> s1Received = Collections.synchronizedList(new ArrayList<>());
            List<String> s2Received = Collections.synchronizedList(new ArrayList<>());
            RecordingSession s1 = new RecordingSession("s1", "usr_a", s1Received);
            collab.join(PROJECT, s1);
            collab.handleOps(PROJECT, s1, 1, List.of(
                    new ObjectMapper().readTree("{\"op\":\"doc-patch\",\"field\":\"title\",\"value\":\"first\"}")));

            assertTrue(flushEntered.await(3, TimeUnit.SECONDS), "scheduled flush should enter DB write");

            // DB flush 阻塞在锁外：此时 op / join / readDocument 必须立即返回
            collab.handleOps(PROJECT, s1, 2, List.of(
                    new ObjectMapper().readTree("{\"op\":\"doc-patch\",\"field\":\"title\",\"value\":\"during-flush\"}")));
            collab.join(PROJECT, new RecordingSession("s2", "usr_b", s2Received));
            String liveDoc = collab.readDocument(PROJECT, "usr_a").orElseThrow().json();

            assertTrue(liveDoc.contains("during-flush"), liveDoc);
            assertTrue(s2Received.get(0).contains("during-flush"), s2Received.get(0));
            assertTrue(s1Received.stream().anyMatch(m -> m.contains("\"seq\":2")), s1Received.toString());

            releaseFlush.countDown();
            // 等首轮落库完成（seq=1），再令全部会话离开触发末轮落库（seq=2）
            collab.leave(PROJECT, "s1");
            collab.leave(PROJECT, "s2");

            assertEquals(2L, flushedSeq.get(), "flush 期间并发写入的新 op 必须留在脏态并由后续 flush 补落");
            assertTrue(workspaces.flushed.contains("during-flush"), workspaces.flushed);
        } finally {
            releaseFlush.countDown();
            collab.shutdown();
        }
    }

    /** 定时防抖 flush 与 leave 同步 flush 并发触发时，每房间 flushLock 应串行化执行，不得撞出虚假 revision 冲突。 */
    @Test
    void concurrentFlushesAreSerializedWithoutSpuriousConflict() throws Exception {
        CountDownLatch flushEntered = new CountDownLatch(1);
        CountDownLatch releaseFlush = new CountDownLatch(1);
        AtomicInteger inFlight = new AtomicInteger();
        AtomicInteger maxConcurrent = new AtomicInteger();
        AtomicInteger conflicts = new AtomicInteger();
        AtomicLong dbRevision = new AtomicLong(0);
        FakeWorkspaces workspaces = new FakeWorkspaces() {
            @Override
            public int flushDocument(String projectId, long expectedRevision, String documentJson,
                                     long lastAppliedSeq, Instant updatedAt, String updatedBy) {
                int current = inFlight.incrementAndGet();
                maxConcurrent.accumulateAndGet(current, Math::max);
                try {
                    if (flushCalls == 0) {
                        flushEntered.countDown();
                        assertTrue(releaseFlush.await(5, TimeUnit.SECONDS), "flush release timed out");
                    }
                    if (!dbRevision.compareAndSet(expectedRevision, expectedRevision + 1)) {
                        conflicts.incrementAndGet();
                        return 0;
                    }
                    return super.flushDocument(projectId, expectedRevision, documentJson, lastAppliedSeq, updatedAt, updatedBy);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException(interrupted);
                } finally {
                    inFlight.decrementAndGet();
                }
            }
        };
        CanvasCollabCase collab = new CanvasCollabCase(
                workspaces, new NoopOpLog(), new FakeProjects(), () -> "usr_a", new ObjectMapper(), 200, 60_000);
        try {
            RecordingSession s1 = new RecordingSession("s1", "usr_a", Collections.synchronizedList(new ArrayList<>()));
            collab.join(PROJECT, s1);
            collab.handleOps(PROJECT, s1, 1, List.of(
                    new ObjectMapper().readTree("{\"op\":\"doc-patch\",\"field\":\"title\",\"value\":\"v1\"}")));

            assertTrue(flushEntered.await(3, TimeUnit.SECONDS), "first flush should start");

            collab.handleOps(PROJECT, s1, 2, List.of(
                    new ObjectMapper().readTree("{\"op\":\"doc-patch\",\"field\":\"title\",\"value\":\"v2\"}")));
            CountDownLatch leaveDone = new CountDownLatch(1);
            Thread leaver = Thread.ofVirtual().start(() -> {
                try {
                    collab.leave(PROJECT, "s1");
                } finally {
                    leaveDone.countDown();
                }
            });
            Thread.sleep(40);
            releaseFlush.countDown();
            assertTrue(leaveDone.await(5, TimeUnit.SECONDS), "leave flush should complete");
            leaver.join(1_000);

            assertEquals(1, maxConcurrent.get(), "同房间同一时刻只允许一个 flush 进入存储层");
            assertEquals(0, conflicts.get(), "串行化后不应产生同进程虚假 CAS 冲突");
            assertEquals(2L, dbRevision.get());
            assertTrue(workspaces.flushed.contains("v2"), workspaces.flushed);
        } finally {
            releaseFlush.countDown();
            collab.shutdown();
        }
    }

    private record RecordingSession(String sessionId, String actorId, List<String> received) implements CollabSession {
        @Override
        public void send(String json) {
            received.add(json);
        }
    }

    private static final class FakeProjects implements ProjectRepository {
        String role = ROLE_OWNER;
        public List<io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }
        public io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity findOwned(String id, String ownerUserId) { return null; }
        public int insert(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity project) { return 1; }
        public int updateOwned(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity project) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
        public String findRole(String projectId, String userId) { return role; }
    }

    private static class FakeWorkspaces implements ProjectWorkspaceRepository {
        WorkspaceSnapshot snapshot;
        String flushed;
        int flushCalls;
        public io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity find(String projectId) { return null; }
        public int insert(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity workspace) { return 1; }
        public int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy) { return 1; }
        public Long findRevision(String projectId) { return 0L; }
        public LastEditor findLastEditor(String projectId) { return null; }
        public WorkspaceSnapshot findSnapshot(String projectId) { return snapshot; }
        public int flushDocument(String projectId, long expectedRevision, String documentJson, long lastAppliedSeq, Instant updatedAt, String updatedBy) {
            flushCalls++;
            flushed = documentJson;
            return 1;
        }
    }

    private static final class NoopOpLog implements CollabOpLogRepository {
        public int appendBatch(String workspaceId, long fromSeq, String actorId, List<String> opJsons) { return opJsons.size(); }
        public List<OpLogEntry> listSince(String workspaceId, long afterSeq, int limit) { return List.of(); }
        public long countSince(String workspaceId, long afterSeq) { return 0; }
    }
}
