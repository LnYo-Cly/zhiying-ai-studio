package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ProjectMemorySettingsRepository;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Y3-PR3 / G6 {@code memory_search} 契约：
 * 租户边界不进模型入参、非成员被拒、空结果、limit 上限、开关关闭返回空。
 * （软删后不可见由 SQL {@code deleted_at is null} 保证，见 {@code AgentProjectMemoryRepositoryDbTest}。）
 */
class HostMemorySearchToolTest {

    /** 与生产同构：Spring 的 ObjectMapper 注册了 JSR-310，工具要能序列化 {@code Instant}。 */
    private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

    private final AgentProjectMemoryRepository memories = mock(AgentProjectMemoryRepository.class);
    private final ProjectRepository projects = mock(ProjectRepository.class);
    private final ProjectMemorySettingsRepository settings = mock(ProjectMemorySettingsRepository.class);
    private final HostMemorySearchTool tool = new HostMemorySearchTool(JSON, memories, projects, settings);

    private static AgentTurnContext ctx(String projectId) {
        return new AgentTurnContext("user_1", projectId, "ws_1", "ses_1", Map.of(), null, null, false);
    }

    private static AgentProjectMemoryEntity memory(String id, String text, Double score) {
        AgentProjectMemoryEntity entity = new AgentProjectMemoryEntity();
        entity.setId(id);
        entity.setProjectId("prj_a");
        entity.setKind("character");
        entity.setText(text);
        entity.setConfidence(0.9d);
        entity.setScore(score);
        entity.setCreatedAt(Instant.parse("2026-11-10T09:12:00Z"));
        entity.setUpdatedAt(Instant.parse("2026-11-10T09:12:00Z"));
        return entity;
    }

    @Test
    void modelSuppliedProjectIdIsIgnored() throws Exception {
        when(projects.findRole("prj_a", "user_1")).thenReturn(ProjectRepository.ROLE_OWNER);
        when(settings.isEnabled("prj_a")).thenReturn(true);
        when(memories.search(eq("prj_a"), isNull(), eq("林澈"), eq(5)))
                .thenReturn(List.of(memory("mem_1", "林澈：雨夜侦探，惯用左手", 0.71d)));

        // 模型伪造了别的项目的 projectId：服务端只认回合上下文里的项目。
        JsonNode out = JSON.readTree(tool.execute(ctx("prj_a"),
                Map.of("query", "林澈", "projectId", "prj_b")));

        assertEquals(1, out.path("total").asInt());
        assertEquals("mem_1", out.path("items").get(0).path("id").asText());
        verify(memories).search(eq("prj_a"), isNull(), eq("林澈"), eq(5));
        verify(memories, never()).search(eq("prj_b"), any(), anyString(), anyInt());
    }

    @Test
    void nonMemberIsDeniedWithoutTouchingMemory() throws Exception {
        when(projects.findRole("prj_a", "user_1")).thenReturn(null);

        JsonNode out = JSON.readTree(tool.execute(ctx("prj_a"), Map.of("query", "林澈")));

        assertEquals("project_forbidden", out.path("error").asText());
        assertEquals(0, out.path("total").asInt());
        assertTrue(out.path("items").isEmpty());
        verifyNoInteractions(memories);
    }

    @Test
    void missingProjectReturnsEmpty() throws Exception {
        assertEquals("{\"items\":[],\"total\":0}", tool.execute(ctx(null), Map.of("query", "林澈")));
        verifyNoInteractions(memories);
    }

    @Test
    void emptyResultIsANormalAnswer() throws Exception {
        when(projects.findRole("prj_a", "user_1")).thenReturn(ProjectRepository.ROLE_VIEWER);
        when(settings.isEnabled("prj_a")).thenReturn(true);
        when(memories.search(eq("prj_a"), isNull(), eq("没记过"), eq(5))).thenReturn(List.of());

        JsonNode out = JSON.readTree(tool.execute(ctx("prj_a"), Map.of("query", "没记过")));

        assertFalse(out.has("error"));
        assertEquals(0, out.path("total").asInt());
        assertTrue(out.path("items").isEmpty());
    }

    @Test
    void limitIsCappedAtTenAndDefaultsToFive() throws Exception {
        when(projects.findRole("prj_a", "user_1")).thenReturn(ProjectRepository.ROLE_VIEWER);
        when(settings.isEnabled("prj_a")).thenReturn(true);

        tool.execute(ctx("prj_a"), Map.of("query", "林澈", "limit", 50));
        verify(memories).search("prj_a", null, "林澈", 10);

        tool.execute(ctx("prj_a"), Map.of("query", "林澈"));
        verify(memories).search("prj_a", null, "林澈", 5);

        tool.execute(ctx("prj_a"), Map.of("query", "林澈", "limit", 0));
        verify(memories).search("prj_a", null, "林澈", 1);
    }

    @Test
    void disabledProjectMemoryReturnsEmpty() throws Exception {
        when(projects.findRole("prj_a", "user_1")).thenReturn(ProjectRepository.ROLE_OWNER);
        when(settings.isEnabled("prj_a")).thenReturn(false);

        JsonNode out = JSON.readTree(tool.execute(ctx("prj_a"), Map.of("query", "林澈")));

        assertEquals(0, out.path("total").asInt());
        verifyNoInteractions(memories);
    }

    @Test
    void unknownKindReturnsEmptyInsteadOfEverything() throws Exception {
        when(projects.findRole("prj_a", "user_1")).thenReturn(ProjectRepository.ROLE_OWNER);
        when(settings.isEnabled("prj_a")).thenReturn(true);

        assertEquals("{\"items\":[],\"total\":0}",
                tool.execute(ctx("prj_a"), Map.of("query", "林澈", "kind", "everything")));
        verifyNoInteractions(memories);
    }
}
