package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ProjectMemorySettingsRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IModelCatalogDao;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Y3-PR3 / G6 抽取任务契约：项目开关、配额、过滤落库、重复投递幂等、模型失败只记日志、
 * 抽取提示词只含 user/assistant/工具摘要（不含 reasoning）。
 */
class StudioProjectMemorySupportTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String PROJECT = "prj_a";

    private final FakeMemories memories = new FakeMemories();
    private final ProjectRepository projects = mock(ProjectRepository.class);
    private final ProjectMemorySettingsRepository settings = mock(ProjectMemorySettingsRepository.class);
    private final AgentCompactionPort port = mock(AgentCompactionPort.class);
    private final IModelCatalogDao catalog = mock(IModelCatalogDao.class);

    private StudioProjectMemorySupport support(int quota) {
        when(projects.findRole(PROJECT, "user_1")).thenReturn(ProjectRepository.ROLE_OWNER);
        StudioProjectMemorySupport support =
                new StudioProjectMemorySupport(memories, projects, settings, port, catalog, JSON, "", quota);
        support.routes((providerId, modelId, wire, userId) ->
                new StudioAgentFactory.ProviderRoute(providerId, modelId,
                        ModelProtocol.fromWireOrNull(wire), "https://example.test/", "test-key"));
        return support;
    }

    @Test
    void nonMemberSkipsExtractionAndModelCall() throws Exception {
        StudioProjectMemorySupport instance = support(500);
        when(projects.findRole(PROJECT, "user_1")).thenReturn(null);
        when(settings.isEnabled(PROJECT)).thenReturn(true);

        int stored = instance.extract(payload("主角叫林澈。"));

        assertEquals(0, stored);
        assertEquals(0, memories.rows.size());
        verify(port, never()).chat(any());
    }

    @Test
    void disabledProjectMemorySkipsTheModelCall() throws Exception {
        when(settings.isEnabled(PROJECT)).thenReturn(false);

        int stored = support(500).extract(payload("主角叫林澈。"));

        assertEquals(0, stored);
        verify(port, never()).chat(any());
    }

    @Test
    void quotaReachedSkipsTheModelCall() throws Exception {
        when(settings.isEnabled(PROJECT)).thenReturn(true);
        memories.countActive = 500;

        int stored = support(500).extract(payload("主角叫林澈。"));

        assertEquals(0, stored);
        verify(port, never()).chat(any());
    }

    @Test
    void filtersCandidatesBeforeStoring() throws Exception {
        when(settings.isEnabled(PROJECT)).thenReturn(true);
        when(port.chat(any())).thenReturn(result("""
                [{"kind":"character","text":"林澈：雨夜侦探","confidence":0.9},
                 {"kind":"style","text":"冷色高反差","confidence":0.4},
                 {"kind":"mood","text":"压抑","confidence":0.9},
                 {"kind":"fact","text":"%s","confidence":0.8}]
                """.formatted("字".repeat(600))));

        int stored = support(500).extract(payload("主角叫林澈。"));

        assertEquals(2, stored);
        assertEquals(2, memories.rows.size());
        assertTrue(memories.rows.stream().allMatch(row -> row.getText().length() <= 500));
        assertTrue(memories.rows.stream().noneMatch(row -> "冷色高反差".equals(row.getText())));
    }

    @Test
    void duplicateDeliveryIsIdempotent() throws Exception {
        when(settings.isEnabled(PROJECT)).thenReturn(true);
        when(port.chat(any())).thenReturn(result(
                "[{\"kind\":\"character\",\"text\":\"林澈：雨夜侦探\",\"confidence\":0.9}]"));
        StudioProjectMemorySupport support = support(500);

        assertEquals(1, support.extract(payload("主角叫林澈。")));
        assertEquals(0, support.extract(payload("主角叫林澈。")));
        assertEquals(1, memories.rows.size());
    }

    @Test
    void modelFailureOnlyLogs() throws Exception {
        when(settings.isEnabled(PROJECT)).thenReturn(true);
        when(port.chat(any())).thenThrow(new IllegalStateException("provider 500"));

        assertDoesNotThrow(() -> support(500).extractQuietly(payload("主角叫林澈。")));
        assertEquals(0, memories.rows.size());
        assertThrows(IllegalStateException.class, () -> support(500).extract(payload("主角叫林澈。")));
    }

    @Test
    void promptCarriesUserAssistantAndToolSummaryOnly() throws Exception {
        when(settings.isEnabled(PROJECT)).thenReturn(true);
        when(port.chat(any())).thenReturn(result("[]"));

        support(500).extract(payload("主角叫林澈，雨夜侦探。"));

        ArgumentCaptor<AgentCompactionPort.Request> captor =
                ArgumentCaptor.forClass(AgentCompactionPort.Request.class);
        verify(port).chat(captor.capture());
        AgentCompactionPort.Request sent = captor.getValue();
        assertEquals(StudioProjectMemorySupport.EXTRACTION_SYSTEM_PROMPT, sent.systemPrompt());
        assertTrue(sent.userText().contains("写一个雨夜侦探"));
        assertTrue(sent.userText().contains("主角叫林澈，雨夜侦探。"));
        assertTrue(sent.userText().contains("canvas_get_state"));
        assertEquals("model_a", sent.modelId());
        assertEquals("https://example.test/", sent.baseUrl());
    }

    private static io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentProjectMemoryExtractionPort.Request
            payload(String assistantText) {
        return new io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentProjectMemoryExtractionPort.Request(
                "user_1", PROJECT, "ws_1", "ses_1", "run_1",
                "provider_a", "model_a", "anthropic_messages",
                "写一个雨夜侦探", assistantText, "canvas_get_state");
    }

    private static AgentCompactionPort.Result result(String text) {
        return new AgentCompactionPort.Result(text, "provider_a", "model_a", "anthropic_messages", 10, 20);
    }

    /** 模拟 {@code (project_id, text_hash) where deleted_at is null} 唯一索引。 */
    private static final class FakeMemories implements AgentProjectMemoryRepository {

        private final List<AgentProjectMemoryEntity> rows = new ArrayList<>();
        private int countActive = -1;

        @Override
        public int insert(AgentProjectMemoryEntity memory) {
            boolean duplicate = rows.stream().anyMatch(row ->
                    row.getProjectId().equals(memory.getProjectId())
                            && row.getTextHash().equals(memory.getTextHash()));
            if (duplicate) {
                return 0;
            }
            rows.add(memory);
            return 1;
        }

        @Override
        public List<AgentProjectMemoryEntity> search(String projectId, String kind, String query, int limit) {
            return List.of();
        }

        @Override
        public List<AgentProjectMemoryEntity> listRecent(String projectId, String kind, int limit) {
            return rows;
        }

        @Override
        public int softDelete(String projectId, String memoryId, Instant deletedAt) {
            return 0;
        }

        @Override
        public int softDeleteAll(String projectId, Instant deletedAt) {
            return 0;
        }

        @Override
        public int countActive(String projectId) {
            return countActive >= 0 ? countActive : rows.size();
        }

        @Override
        public int purgeDeletedBefore(Instant cutoff) {
            return 0;
        }
    }
}
