package io.github.lnyocly.zhiying.infrastructure.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.IProjectWorkspaceDao;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/** B-WS-01 回归：collab flush 在冷启动（无行）时必须落行，不能 UPDATE 0 行静默丢弃。 */
class ProjectWorkspaceRepositoryAdapterTest {

    private static final Instant NOW = Instant.parse("2026-09-17T00:00:00Z");

    @Test
    void flushInsertsRowWhenMissing() {
        FakeDao dao = new FakeDao();
        dao.updateResult = 0; // 行不存在
        ProjectWorkspaceRepositoryAdapter adapter = new ProjectWorkspaceRepositoryAdapter(dao);

        int result = adapter.flushDocument("prj_1", "{}", 3L, NOW, "usr_a");

        assertEquals(1, result);
        assertNotNull(dao.inserted, "missing row must be inserted, not silently dropped");
        assertEquals("prj_1", dao.inserted.getProjectId());
        assertEquals("{}", dao.inserted.getDocumentJson());
        assertEquals(1, dao.inserted.getRevision());
        assertEquals("usr_a", dao.inserted.getUpdatedBy());
    }

    @Test
    void flushUpdatesExistingRow() {
        FakeDao dao = new FakeDao();
        dao.updateResult = 1;
        ProjectWorkspaceRepositoryAdapter adapter = new ProjectWorkspaceRepositoryAdapter(dao);

        assertEquals(1, adapter.flushDocument("prj_1", "{}", 3L, NOW, "usr_a"));
        assertEquals(null, dao.inserted, "existing row must not take the insert path");
    }

    @Test
    void flushRetriesUpdateOnInsertRace() {
        FakeDao dao = new FakeDao();
        dao.updateResult = 0;
        dao.insertThrows = true; // REST 通道并发先建行
        dao.updateResultAfterRace = 1;
        ProjectWorkspaceRepositoryAdapter adapter = new ProjectWorkspaceRepositoryAdapter(dao);

        assertEquals(1, adapter.flushDocument("prj_1", "{}", 3L, NOW, "usr_a"));
        assertEquals(2, dao.updateCalls, "duplicate key must fall back to update");
    }

    private static final class FakeDao implements IProjectWorkspaceDao {
        int updateResult = 1;
        int updateResultAfterRace = 0;
        int updateCalls;
        boolean insertThrows;
        ProjectWorkspaceEntity inserted;

        public ProjectWorkspaceEntity find(String projectId) { return null; }
        public Long findRevision(String projectId) { return null; }
        public int flushDocument(String projectId, String documentJson, long lastAppliedSeq, Instant updatedAt, String updatedBy) {
            updateCalls++;
            return updateCalls > 1 ? updateResultAfterRace : updateResult;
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
