package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceSaveRequestDTO;
import io.github.lnyocly.zhiying.cases.studio.IProjectWorkspaceCase;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.cases.studio.ProjectWorkspaceCaseImpl;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.LastEditor;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.WorkspaceSnapshot;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * W5 G1 regression (preservation, not loss): a collab room flush must not overwrite a
 * concurrent REST PUT of the same workspace row.
 *
 * Reachable scenario: tab A edits through the collab room; tab B has no WS session and saves
 * through the revision-checked REST PUT. The room holds its own document baseline, so its
 * flush is guarded by the row revision it loaded; on a lost CAS it reloads the row and
 * replays the unflushed op-log tail (the existing CollabRoom.load semantics) before one retry.
 *
 * All three cases drive the production flush path (CanvasCollabCase join/handleOps/leave).
 */
@SpringBootTest(properties = {
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
@Transactional
class CollabFlushRevisionRaceDbTest {

    private static final String PROJECT = "prj_w5_g1_race";
    private static final String USER = "usr_w5_g1_race";
    private static final Instant NOW = Instant.now();
    /** 远大于测试时长的防抖：leave 同步 flush，调度器线程不会抢先落库。 */
    private static final long NO_DEBOUNCE = 60_000;
    /** 驱逐远大于测试时长：事务内用例不等驱逐任务，避免事务外写入污染共享库。 */
    private static final long NO_EVICT = 3_600_000;
    /** 空房延迟 flush 用例的驱逐周期：小到能在测试内观察到调度器重试落库。 */
    private static final long EVICT_FAST = 100;
    /** 在线会话 applyServerOps 用例的防抖：小到能在测试内观察到调度器落库。 */
    private static final long DEBOUNCE_FAST = 200;

    @Autowired ProjectWorkspaceRepository workspaces;
    @Autowired CollabOpLogRepository opLog;
    @Autowired ProjectRepository projects;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;

    private IProjectWorkspaceCase restCase;

    @Test
    void roomFlushPreservesConcurrentRestEdit() throws Exception {
        seedProject();
        restCase = restCase();
        restCase.save(PROJECT, request(0, "base", "base-prompt")); // revision 1

        CanvasCollabCase collab = collabCase(workspaces);
        RecordingSession tabA = new RecordingSession("s1", USER);
        collab.join(PROJECT, tabA);

        // tab B (no WS) saves at revision 1 -> row revision 2, last_applied_seq untouched.
        restCase.save(PROJECT, request(1, "base", "tab-b-prompt"));

        // room applies one op (op-log seq 1); the last session leaves -> production flush path.
        collab.handleOps(PROJECT, tabA, 1L, List.of(docPatch("title", "tab-a-room")));
        collab.leave(PROJECT, "s1");

        Row row = readRow();
        System.out.println("W5-G1 PRESERVED revision=" + row.revision + " seq=" + row.lastAppliedSeq
                + " workflow=" + row.workflow + " opLogRows=" + opLogRows());
        assertEquals(3L, row.revision, "flush must land on top of the concurrent REST write");
        assertEquals(1L, row.lastAppliedSeq);
        assertEquals("tab-a-room", row.workflow.path("title").asText(), "the room op must be persisted");
        assertEquals("tab-b-prompt", row.workflow.path("prompt").asText(),
                "tab B's REST edit must survive the room flush");
        assertEquals(1L, opLogRows());
    }

    @Test
    void cleanRoomLeaveDoesNotBumpRevision() throws Exception {
        seedProject();
        restCase = restCase();
        restCase.save(PROJECT, request(0, "base", "base-prompt")); // revision 1

        CanvasCollabCase collab = collabCase(workspaces);
        collab.join(PROJECT, new RecordingSession("s1", USER));
        collab.leave(PROJECT, "s1"); // no ops -> clean room -> no write

        Row row = readRow();
        assertEquals(1L, row.revision, "a clean room must not rewrite the row (spurious 409 for others)");
        assertEquals(0L, row.lastAppliedSeq);
        assertEquals("base", row.workflow.path("title").asText());
        assertEquals("base-prompt", row.workflow.path("prompt").asText());
        assertEquals(0L, opLogRows());
    }

    @Test
    void repeatedConflictKeepsUnflushedOpsAndRecovers() throws Exception {
        seedProject();
        restCase = restCase();
        restCase.save(PROJECT, request(0, "base", "base-prompt")); // revision 1

        AtomicInteger injected = new AtomicInteger();
        boolean[] keepCompeting = {true};
        ProjectWorkspaceRepository competing = new ConflictInjectingWorkspaces(workspaces, () -> {
            if (keepCompeting[0]) {
                long current = workspaces.findSnapshot(PROJECT).revision();
                restCase.save(PROJECT, request(current, "base", "tab-b-prompt"));
                injected.incrementAndGet();
            }
        });

        CanvasCollabCase collab = collabCase(competing);
        RecordingSession tabA = new RecordingSession("s1", USER);
        collab.join(PROJECT, tabA);
        collab.handleOps(PROJECT, tabA, 1L, List.of(docPatch("title", "tab-a-room")));
        collab.leave(PROJECT, "s1"); // guarded flush + its single bounded retry both lose the CAS race

        assertEquals(2, injected.get(), "the guarded flush and its one retry must both observe the conflict");
        Row conflicted = readRow();
        assertEquals("tab-b-prompt", conflicted.workflow.path("prompt").asText(),
                "the room must not overwrite the concurrent REST write");
        assertEquals(0L, conflicted.lastAppliedSeq, "the room op stays unflushed");
        assertEquals(1L, opLogRows(), "the unflushed op is still recoverable from the op_log");

        // the next production flush (leave/evict) reloads and replays the op-log tail: nothing lost
        keepCompeting[0] = false;
        collab.leave(PROJECT, "s1");

        Row recovered = readRow();
        assertEquals("tab-a-room", recovered.workflow.path("title").asText());
        assertEquals("tab-b-prompt", recovered.workflow.path("prompt").asText());
        assertEquals(1L, recovered.lastAppliedSeq);
    }

    /**
     * 冷启动 INSERT 必须把行基线 last_applied_seq 写成文档已物化的 seq：否则下次房间重载会从 0
     * 重放整段 op_log，而协议里的 `-` 数组追加不是幂等的，会把已落库的元素再追加一遍。
     */
    @Test
    void coldStartInsertBaselineMatchesDocumentAndReloadDoesNotReplay() throws Exception {
        seedProject();
        CanvasCollabCase collab = collabCase(workspaces);
        RecordingSession tabA = new RecordingSession("s1", USER);
        collab.join(PROJECT, tabA);
        collab.handleOps(PROJECT, tabA, 1L, List.of(mapper.readTree(
                "{\"op\":\"node-create\",\"node\":{\"id\":\"n_script\",\"kind\":\"text\","
                        + "\"content\":{\"scenes\":[{\"id\":\"sc_1\",\"shots\":[]}]}}}")));
        collab.handleOps(PROJECT, tabA, 2L, List.of(mapper.readTree(
                "{\"op\":\"prop-patch\",\"nodeId\":\"n_script\","
                        + "\"pointer\":\"/content/scenes/id:sc_1/shots/-\",\"value\":{\"id\":\"sh_1\"}}")));
        collab.leave(PROJECT, "s1"); // cold start: UPDATE 0 rows -> INSERT

        Row inserted = readRow();
        assertEquals(2L, inserted.lastAppliedSeq,
                "cold-start INSERT must record the applied seq, not leave the column default 0");
        assertEquals(1, shots(inserted.workflow), "the document holds the appended shot once");

        CanvasCollabCase reloaded = collabCase(workspaces);
        RecordingSession tabB = new RecordingSession("s2", USER);
        reloaded.join(PROJECT, tabB); // room load replays the op-log tail after last_applied_seq
        reloaded.leave(PROJECT, "s2");

        Row afterReload = readRow();
        assertEquals(2L, afterReload.lastAppliedSeq);
        assertEquals(1, shots(afterReload.workflow),
                "an already-applied `-` append must not be replayed into a duplicate");
    }

    /**
     * 无会话 applyServerOps 连丢两次 CAS 时必须保留脏房间：驱逐调度随后自行重试落库，不需要再 join
     * 或再发 op，REST 读取才能看到这次受理的 op。非事务——调度线程要看到已提交的行与 op_log。
     */
    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void noSessionServerOpsKeepsDirtyRoomAndDeferredFlushRecovers() throws Exception {
        seedProject();
        try {
            restCase = restCase();
            restCase.save(PROJECT, request(0, "base", "base-prompt")); // revision 1

            AtomicInteger conflicts = new AtomicInteger(2); // 房间 flush 的两次 CAS 都输给并发 REST PUT
            ProjectWorkspaceRepository competing = new ConflictInjectingWorkspaces(workspaces, () -> {
                if (conflicts.getAndDecrement() > 0) {
                    long current = workspaces.findSnapshot(PROJECT).revision();
                    restCase.save(PROJECT, request(current, "base", "tab-b-prompt"));
                }
            });
            CanvasCollabCase collab = new CanvasCollabCase(
                    competing, opLog, projects, () -> USER, mapper, NO_DEBOUNCE, EVICT_FAST);

            JsonNode op = mapper.readTree(
                    "{\"op\":\"node-create\",\"node\":{\"id\":\"n_mcp\",\"kind\":\"text\"}}");
            assertEquals(1L, collab.applyServerOps(PROJECT, List.of(op)), "op accepted (seq assigned)");

            Row conflicted = readRow();
            assertEquals(0L, conflicted.lastAppliedSeq, "both CAS attempts lost: document not materialised yet");

            // 不再 join、不再发 op：空房驱逐调度必须自己把 op 落进 document
            Row recovered = null;
            long deadline = System.currentTimeMillis() + 10_000;
            while (System.currentTimeMillis() < deadline) {
                recovered = readRow();
                if (recovered.lastAppliedSeq == 1L) {
                    break;
                }
                Thread.sleep(50);
            }
            assertTrue(recovered != null && recovered.lastAppliedSeq == 1L,
                    "the deferred eviction flush must persist the accepted op without a new join/op");
            assertEquals("n_mcp", recovered.workflow.path("nodes").path(0).path("id").asText());
            assertEquals("tab-b-prompt", recovered.workflow.path("prompt").asText(),
                    "the concurrent REST edit must survive the deferred flush");
        } finally {
            cleanup();
        }
    }

    /**
     * 在线会话下 applyServerOps（MCP 受控写面）受理的 op 必须在防抖窗口内物化进 document：
     * 房间有活跃 WS 会话时沿用防抖 flush，而不是等下一次 WS op 或 leave 才落库。
     * 非事务——防抖 flush 在调度线程执行，需看到已提交的行与 op_log。
     */
    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void liveRoomServerOpsMaterialisesWithoutAnotherWsOpOrLeave() throws Exception {
        seedProject();
        try {
            restCase = restCase();
            restCase.save(PROJECT, request(0, "base", "base-prompt")); // revision 1

            CanvasCollabCase collab = new CanvasCollabCase(
                    workspaces, opLog, projects, () -> USER, mapper, DEBOUNCE_FAST, NO_EVICT);
            RecordingSession tabA = new RecordingSession("s1", USER);
            collab.join(PROJECT, tabA); // live session stays connected; no further WS op or leave

            JsonNode op = mapper.readTree(
                    "{\"op\":\"node-create\",\"node\":{\"id\":\"n_mcp\",\"kind\":\"text\"}}");
            assertEquals(1L, collab.applyServerOps(PROJECT, List.of(op)), "op accepted (seq assigned)");

            Row materialised = null;
            long deadline = System.currentTimeMillis() + 10_000;
            while (System.currentTimeMillis() < deadline) {
                materialised = readRow();
                if (materialised.lastAppliedSeq == 1L) {
                    break;
                }
                Thread.sleep(50);
            }
            assertTrue(materialised != null && materialised.lastAppliedSeq == 1L,
                    "an accepted MCP op into a live room must materialise without another WS op or leave");
            assertEquals("n_mcp", materialised.workflow.path("nodes").path(0).path("id").asText());
            collab.leave(PROJECT, "s1");
        } finally {
            cleanup();
        }
    }

    // ---- helpers ----

    private void seedProject() {
        users.insert(new UserEntity(USER, "w5-g1-race@example.test", "w5-g1-race@example.test",
                "w5-g1-race", "active", NOW, NOW));
        projects.insert(new ProjectEntity(PROJECT, USER, "race", null, "active", null, NOW, NOW));
    }

    private IProjectWorkspaceCase restCase() {
        return new ProjectWorkspaceCaseImpl(workspaces, new ProjectAccessGuard(projects, () -> USER), () -> USER, mapper);
    }

    private CanvasCollabCase collabCase(ProjectWorkspaceRepository repo) {
        return new CanvasCollabCase(repo, opLog, projects, () -> USER, mapper, NO_DEBOUNCE, NO_EVICT);
    }

    private Row readRow() throws Exception {
        long revision = jdbc.queryForObject(
                "select revision from studio_project_workspace where project_id = ?", Long.class, PROJECT);
        long seq = jdbc.queryForObject(
                "select last_applied_seq from studio_project_workspace where project_id = ?", Long.class, PROJECT);
        String document = jdbc.queryForObject(
                "select document_json::text from studio_project_workspace where project_id = ?", String.class, PROJECT);
        return new Row(revision, seq, mapper.readTree(document).path("workflow"));
    }

    private long opLogRows() {
        return jdbc.queryForObject(
                "select count(*) from workspace_op_log where workspace_id = ?", Long.class, PROJECT);
    }

    private int shots(JsonNode workflow) {
        return workflow.path("nodes").path(0).path("content").path("scenes").path(0).path("shots").size();
    }

    private void cleanup() {
        jdbc.update("delete from workspace_op_log where workspace_id = ?", PROJECT);
        jdbc.update("delete from studio_project_workspace where project_id = ?", PROJECT);
        jdbc.update("delete from studio_project where id = ?", PROJECT);
        jdbc.update("delete from identity_user where id = ?", USER);
    }

    private JsonNode docPatch(String field, String value) throws Exception {
        return mapper.readTree("{\"op\":\"doc-patch\",\"field\":\"" + field + "\",\"value\":\"" + value + "\"}");
    }

    private ProjectWorkspaceSaveRequestDTO request(long expectedRevision, String title, String prompt)
            throws Exception {
        JsonNode workflow = mapper.readTree("{\"schemaVersion\":1,\"projectId\":\"" + PROJECT
                + "\",\"nodes\":[],\"edges\":[],\"title\":\"" + title + "\",\"prompt\":\"" + prompt + "\"}");
        JsonNode worldbook = mapper.readTree("{\"schemaVersion\":1,\"projectId\":\"" + PROJECT
                + "\",\"entries\":[],\"hardRules\":[],\"tone\":\"\",\"style\":\"\"}");
        return new ProjectWorkspaceSaveRequestDTO("workspace-document.v1", expectedRevision, workflow, worldbook);
    }

    private record Row(long revision, long lastAppliedSeq, JsonNode workflow) {
    }

    private record RecordingSession(String sessionId, String actorId) implements CollabSession {
        @Override
        public void send(String json) {
        }
    }

    @FunctionalInterface
    private interface ConflictInjector {
        void inject() throws Exception;
    }

    /** 每次房间 flush 前先落一笔并发 REST PUT（模拟持续竞争）。 */
    private static final class ConflictInjectingWorkspaces implements ProjectWorkspaceRepository {
        private final ProjectWorkspaceRepository delegate;
        private final ConflictInjector injector;

        ConflictInjectingWorkspaces(ProjectWorkspaceRepository delegate, ConflictInjector injector) {
            this.delegate = delegate;
            this.injector = injector;
        }

        @Override
        public ProjectWorkspaceEntity find(String projectId) {
            return delegate.find(projectId);
        }

        @Override
        public int insert(ProjectWorkspaceEntity workspace) {
            return delegate.insert(workspace);
        }

        @Override
        public int updateIfRevision(String projectId, long expectedRevision, String documentJson,
                                    Instant updatedAt, String updatedBy) {
            return delegate.updateIfRevision(projectId, expectedRevision, documentJson, updatedAt, updatedBy);
        }

        @Override
        public LastEditor findLastEditor(String projectId) {
            return delegate.findLastEditor(projectId);
        }

        @Override
        public Long findRevision(String projectId) {
            return delegate.findRevision(projectId);
        }

        @Override
        public WorkspaceSnapshot findSnapshot(String projectId) {
            return delegate.findSnapshot(projectId);
        }

        @Override
        public int flushDocument(String projectId, long expectedRevision, String documentJson, long lastAppliedSeq,
                                 Instant updatedAt, String updatedBy) {
            try {
                injector.inject();
            } catch (Exception exception) {
                throw new IllegalStateException(exception);
            }
            return delegate.flushDocument(projectId, expectedRevision, documentJson, lastAppliedSeq, updatedAt, updatedBy);
        }
    }
}
