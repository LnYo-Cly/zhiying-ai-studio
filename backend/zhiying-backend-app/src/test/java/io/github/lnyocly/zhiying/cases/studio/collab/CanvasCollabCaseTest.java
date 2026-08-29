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

    private CanvasCollabCase newCollabCase() {
        ObjectMapper mapper = new ObjectMapper();
        return new CanvasCollabCase(
                new FakeWorkspaces(), new NoopOpLog(), new FakeProjects(), mapper, 200);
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
        public io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity find(String projectId) { return null; }
        public int insert(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity workspace) { return 1; }
        public int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy) { return 1; }
        public Long findRevision(String projectId) { return 0L; }
        public LastEditor findLastEditor(String projectId) { return null; }
        public WorkspaceSnapshot findSnapshot(String projectId) { return null; }
        public int flushDocument(String projectId, String documentJson, long lastAppliedSeq, Instant updatedAt, String updatedBy) { return 1; }
    }

    private static final class NoopOpLog implements CollabOpLogRepository {
        public int appendBatch(String workspaceId, long fromSeq, String actorId, List<String> opJsons) { return opJsons.size(); }
        public List<OpLogEntry> listSince(String workspaceId, long afterSeq, int limit) { return List.of(); }
        public long countSince(String workspaceId, long afterSeq) { return 0; }
    }
}
