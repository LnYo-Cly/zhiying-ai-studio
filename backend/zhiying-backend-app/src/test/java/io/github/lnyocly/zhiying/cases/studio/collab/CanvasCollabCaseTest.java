package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
        collab.join(PROJECT, new RecordingSession("s1", "usr_a", new ArrayList<>()));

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
                workspaces, new NoopOpLog(), new FakeProjects(), mapper, 200);
    }

    private record RecordingSession(String sessionId, String actorId, List<String> received) implements CollabSession {
        @Override
        public void send(String json) {
            received.add(json);
        }
    }

    private static final class FakeProjects implements ProjectRepository {
        public List<io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }
        public io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity findOwned(String id, String ownerUserId) { return null; }
        public int insert(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity project) { return 1; }
        public int updateOwned(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity project) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
        public String findRole(String projectId, String userId) { return ROLE_OWNER; }
    }

    private static final class FakeWorkspaces implements ProjectWorkspaceRepository {
        WorkspaceSnapshot snapshot;
        String flushed;
        public io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity find(String projectId) { return null; }
        public int insert(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity workspace) { return 1; }
        public int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy) { return 1; }
        public Long findRevision(String projectId) { return 0L; }
        public LastEditor findLastEditor(String projectId) { return null; }
        public WorkspaceSnapshot findSnapshot(String projectId) { return snapshot; }
        public int flushDocument(String projectId, String documentJson, long lastAppliedSeq, Instant updatedAt, String updatedBy) { flushed = documentJson; return 1; }
    }

    private static final class NoopOpLog implements CollabOpLogRepository {
        public int appendBatch(String workspaceId, long fromSeq, String actorId, List<String> opJsons) { return opJsons.size(); }
        public List<OpLogEntry> listSince(String workspaceId, long afterSeq, int limit) { return List.of(); }
        public long countSince(String workspaceId, long afterSeq) { return 0; }
    }
}
