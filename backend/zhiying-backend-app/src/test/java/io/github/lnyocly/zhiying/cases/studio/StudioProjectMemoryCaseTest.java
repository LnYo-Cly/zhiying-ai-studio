package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.ProjectMemoryListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.UpdateProjectMemorySettingsRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ProjectMemorySettingsRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Y3-PR3 / G6 隐私面权限（设计 §4.5）：列表=viewer 起、单条软删=editor 起、
 * 清空与开关=owner；非成员按「项目不存在或无权访问」404。
 */
class StudioProjectMemoryCaseTest {

    private static final String PROJECT = "prj_a";

    private final FakeMemories memories = new FakeMemories();
    private final ProjectRepository projects = mock(ProjectRepository.class);
    private final ProjectMemorySettingsRepository settings = mock(ProjectMemorySettingsRepository.class);
    private String actingUser = "user_owner";
    private final StudioProjectMemoryCaseImpl service = new StudioProjectMemoryCaseImpl(memories, settings,
            new ProjectAccessGuard(projects, () -> actingUser));

    @Test
    void viewerCanListButCannotDeleteClearOrToggle() {
        actingUser = "user_viewer";
        when(projects.findRole(PROJECT, actingUser)).thenReturn(ProjectRepository.ROLE_VIEWER);
        memories.rows.add(memory("mem_1"));

        ProjectMemoryListResponseDTO list = service.list(PROJECT, null, null);
        assertEquals(1, list.items().size());

        assertForbidden(() -> service.delete(PROJECT, "mem_1"));
        assertForbidden(() -> service.clear(PROJECT));
        assertForbidden(() -> service.updateSettings(PROJECT, new UpdateProjectMemorySettingsRequestDTO(false)));
        assertEquals(1, memories.rows.size());
    }

    @Test
    void editorCanDeleteOneButNotClearOrToggle() {
        actingUser = "user_editor";
        when(projects.findRole(PROJECT, actingUser)).thenReturn(ProjectRepository.ROLE_EDITOR);
        memories.rows.add(memory("mem_1"));

        service.delete(PROJECT, "mem_1");
        assertEquals(0, memories.visible().size());

        assertForbidden(() -> service.clear(PROJECT));
        assertForbidden(() -> service.updateSettings(PROJECT, new UpdateProjectMemorySettingsRequestDTO(false)));
    }

    @Test
    void ownerCanClearAndToggle() {
        when(projects.findRole(PROJECT, actingUser)).thenReturn(ProjectRepository.ROLE_OWNER);
        when(settings.isEnabled(PROJECT)).thenReturn(true);
        memories.rows.add(memory("mem_1"));

        assertEquals(1, service.clear(PROJECT));
        assertEquals(0, memories.visible().size());

        assertTrue(service.settings(PROJECT).enabled());
        assertFalse(service.updateSettings(PROJECT, new UpdateProjectMemorySettingsRequestDTO(false)).enabled());
        verify(settings).updateEnabled(eq(PROJECT), eq(false), any(Instant.class));
    }

    @Test
    void nonMemberIsNotFoundOnEveryEntry() {
        when(projects.findRole(anyString(), anyString())).thenReturn(null);

        ApiProblem list = assertThrows(ApiProblem.class, () -> service.list(PROJECT, null, null));
        assertEquals(HttpStatus.NOT_FOUND, list.status());
        assertEquals("project_not_found", list.code());
        assertThrows(ApiProblem.class, () -> service.delete(PROJECT, "mem_1"));
        assertThrows(ApiProblem.class, () -> service.clear(PROJECT));
        assertThrows(ApiProblem.class, () -> service.settings(PROJECT));
        assertThrows(ApiProblem.class, () -> service.updateSettings(PROJECT,
                new UpdateProjectMemorySettingsRequestDTO(false)));
        verify(settings, never()).updateEnabled(anyString(), anyBoolean(), any());
    }

    @Test
    void deletingAnUnknownOrAlreadyDeletedMemoryIsNotFound() {
        when(projects.findRole(PROJECT, actingUser)).thenReturn(ProjectRepository.ROLE_OWNER);

        ApiProblem missing = assertThrows(ApiProblem.class, () -> service.delete(PROJECT, "mem_missing"));
        assertEquals("memory_not_found", missing.code());
    }

    @Test
    void unknownKindFilterIsRejected() {
        when(projects.findRole(PROJECT, actingUser)).thenReturn(ProjectRepository.ROLE_VIEWER);

        ApiProblem invalid = assertThrows(ApiProblem.class, () -> service.list(PROJECT, "mood", null));
        assertEquals(HttpStatus.BAD_REQUEST, invalid.status());
        assertEquals("invalid_request", invalid.code());
        assertTrue(memories.lastKind == null);
    }

    @Test
    void searchUsesSimilarityPathAndKeepsScore() {
        when(projects.findRole(PROJECT, actingUser)).thenReturn(ProjectRepository.ROLE_VIEWER);
        AgentProjectMemoryEntity row = memory("mem_1");
        row.setScore(0.71d);
        memories.searchRows = List.of(row);

        ProjectMemoryListResponseDTO found = service.list(PROJECT, "character", "林澈");

        assertEquals(1, found.items().size());
        assertEquals(0.71d, found.items().get(0).score());
        assertEquals("character", memories.lastKind);
        assertEquals("林澈", memories.lastQuery);
    }

    private static void assertForbidden(org.junit.jupiter.api.function.Executable action) {
        ApiProblem problem = assertThrows(ApiProblem.class, action);
        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals("project_forbidden", problem.code());
    }

    private static AgentProjectMemoryEntity memory(String id) {
        AgentProjectMemoryEntity entity = new AgentProjectMemoryEntity();
        entity.setId(id);
        entity.setProjectId(PROJECT);
        entity.setKind("character");
        entity.setText("林澈：雨夜侦探");
        entity.setConfidence(0.9d);
        entity.setCreatedAt(Instant.now());
        entity.setUpdatedAt(Instant.now());
        return entity;
    }

    /** 内存实现：软删只打标记，用来验证「删完立即不可见」。 */
    private static final class FakeMemories implements AgentProjectMemoryRepository {

        private final List<AgentProjectMemoryEntity> rows = new ArrayList<>();
        private final Set<String> deleted = new java.util.HashSet<>();
        private List<AgentProjectMemoryEntity> searchRows = List.of();
        private String lastKind;
        private String lastQuery;

        List<AgentProjectMemoryEntity> visible() {
            return rows.stream().filter(row -> !deleted.contains(row.getId())).toList();
        }

        @Override
        public int insert(AgentProjectMemoryEntity memory) {
            rows.add(memory);
            return 1;
        }

        @Override
        public List<AgentProjectMemoryEntity> search(String projectId, String kind, String query, int limit) {
            lastKind = kind;
            lastQuery = query;
            return searchRows;
        }

        @Override
        public List<AgentProjectMemoryEntity> listRecent(String projectId, String kind, int limit) {
            return visible();
        }

        @Override
        public int softDelete(String projectId, String memoryId, Instant deletedAt) {
            if (visible().stream().noneMatch(row -> row.getId().equals(memoryId))) {
                return 0;
            }
            deleted.add(memoryId);
            return 1;
        }

        @Override
        public int softDeleteAll(String projectId, Instant deletedAt) {
            List<AgentProjectMemoryEntity> still = visible();
            still.forEach(row -> deleted.add(row.getId()));
            return still.size();
        }

        @Override
        public int countActive(String projectId) {
            return visible().size();
        }

        @Override
        public int purgeDeletedBefore(Instant cutoff) {
            return 0;
        }
    }
}
