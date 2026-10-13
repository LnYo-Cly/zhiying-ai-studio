package io.github.lnyocly.zhiying.infrastructure.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.IProjectWorkspaceDao;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * B-WS-01 + W5 G1：collab flush 的写语义——冷启动（房间加载时无行，expectedRevision=0）补 INSERT；
 * 行已存在但 revision 已被并发写者推进时返回 0，不覆盖（交给房间按 findSnapshot 重载后重试）。
 */
class ProjectWorkspaceRepositoryAdapterTest {

    private static final Instant NOW = Instant.parse("2026-09-17T00:00:00Z");

    @Test
    void flushInsertsRowWhenColdStartRowMissing() {
        FakeDao dao = new FakeDao();
        dao.updateResult = 0; // 行不存在（房间加载时 revision=0）
        ProjectWorkspaceRepositoryAdapter adapter = new ProjectWorkspaceRepositoryAdapter(dao);

        int result = adapter.flushDocument("prj_1", 0L, "{}", 3L, NOW, "usr_a");

        assertEquals(1, result);
        assertNotNull(dao.inserted, "missing row must be inserted, not silently dropped");
        assertEquals("prj_1", dao.inserted.getProjectId());
        assertEquals("{}", dao.inserted.getDocumentJson());
        assertEquals(1, dao.inserted.getRevision());
        assertEquals(3L, dao.inserted.getLastAppliedSeq(),
                "cold-start INSERT must carry the applied seq so the row baseline matches the document");
        assertEquals("usr_a", dao.inserted.getUpdatedBy());
    }

    @Test
    void flushUpdatesExistingRowAtExpectedRevision() {
        FakeDao dao = new FakeDao();
        dao.updateResult = 1;
        ProjectWorkspaceRepositoryAdapter adapter = new ProjectWorkspaceRepositoryAdapter(dao);

        assertEquals(1, adapter.flushDocument("prj_1", 2L, "{}", 3L, NOW, "usr_a"));
        assertNull(dao.inserted, "existing row must not take the insert path");
        assertEquals(2L, dao.lastExpectedRevision);
    }

    @Test
    void flushReportsConflictWithoutOverwritingWhenRevisionAdvanced() {
        FakeDao dao = new FakeDao();
        dao.updateResult = 0; // 行在，但 revision 已被并发 REST PUT 推进
        ProjectWorkspaceRepositoryAdapter adapter = new ProjectWorkspaceRepositoryAdapter(dao);

        assertEquals(0, adapter.flushDocument("prj_1", 2L, "{}", 3L, NOW, "usr_a"));
        assertNull(dao.inserted, "a revision conflict must not fall back to INSERT");
    }

    @Test
    void flushReportsConflictWhenColdStartInsertRacesRestCreate() {
        FakeDao dao = new FakeDao();
        dao.updateResult = 0;
        dao.insertThrows = true; // REST 并发先建行（revision 1）
        ProjectWorkspaceRepositoryAdapter adapter = new ProjectWorkspaceRepositoryAdapter(dao);

        assertEquals(0, adapter.flushDocument("prj_1", 0L, "{}", 3L, NOW, "usr_a"));
        assertNull(dao.inserted, "losing the cold-start insert race must let the room reload, not overwrite");
    }

    private static final class FakeDao implements IProjectWorkspaceDao {
        int updateResult = 1;
        boolean insertThrows;
        long lastExpectedRevision = -1;
        ProjectWorkspaceEntity inserted;

        public ProjectWorkspaceEntity find(String projectId) { return null; }
        public Long findRevision(String projectId) { return null; }
        public int flushDocument(String projectId, long expectedRevision, String documentJson, long lastAppliedSeq, Instant updatedAt, String updatedBy) {
            lastExpectedRevision = expectedRevision;
            return updateResult;
        }
        public io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.WorkspaceSnapshot findSnapshot(String projectId) { return null; }
        public int insert(ProjectWorkspaceEntity workspace) {
            if (insertThrows) throw new DuplicateKeyException("dup");
            inserted = workspace;
            return 1;
        }
        public io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.LastEditor findLastEditor(String projectId) { return null; }
        public int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy) { return 0; }
    }
}
