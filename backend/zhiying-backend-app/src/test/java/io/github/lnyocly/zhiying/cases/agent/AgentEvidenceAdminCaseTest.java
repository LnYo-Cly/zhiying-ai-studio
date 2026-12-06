package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentEvidencePageResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** P3 gap 7: admin audit over durable harness evidence (filter + page). */
class AgentEvidenceAdminCaseTest {

    private static Map<String, Object> evidence(String evidenceId, String taskId, String kind, long at) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("evidenceId", evidenceId);
        view.put("taskId", taskId);
        view.put("executionId", "exe_1");
        view.put("kind", kind);
        view.put("summary", "{\"shots\":[]}");
        view.put("actorKind", "agent");
        view.put("actorId", "zhiying-studio");
        view.put("createdAtEpochMs", at);
        return view;
    }

    @Test
    void pagesAndMapsEvidence() {
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEvidence(anyInt())).thenReturn(List.of(
                evidence("ev_3", "ep:proj_1:2", "episode_review", 3L),
                evidence("ev_2", "ep:proj_1:1", "episode_review", 2L),
                evidence("ev_1", "ep:proj_9:1", "episode_review", 1L)));
        IAgentEvidenceAdminCase adminCase = new AgentEvidenceAdminCaseImpl(runtime);

        AgentEvidencePageResponseDTO page = adminCase.list(null, null, 2, 2);

        assertEquals(3L, page.total());
        assertEquals(2, page.page());
        assertEquals(1, page.items().size());
        assertEquals("ev_1", page.items().get(0).evidenceId());
        assertEquals("zhiying-studio", page.items().get(0).actorId());
    }

    @Test
    void filtersByTaskSubstringAndExactKind() {
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        Map<String, Object> seasonEvidence = evidence("ev_9", "serial:proj_1", "season_review", 9L);
        seasonEvidence.put("actorKind", "system");
        when(runtime.listEvidence(anyInt())).thenReturn(List.of(
                seasonEvidence,
                evidence("ev_3", "ep:proj_1:2", "episode_review", 3L),
                evidence("ev_2", "ep:proj_2:1", "episode_review", 2L)));
        IAgentEvidenceAdminCase adminCase = new AgentEvidenceAdminCaseImpl(runtime);

        AgentEvidencePageResponseDTO byTask = adminCase.list("proj_1", null, 1, 20);
        assertEquals(2L, byTask.total());
        assertEquals("ev_9", byTask.items().get(0).evidenceId());

        AgentEvidencePageResponseDTO byKind = adminCase.list(null, "season_review", 1, 20);
        assertEquals(1L, byKind.total());
        assertEquals("system", byKind.items().get(0).actorKind());
    }

    @Test
    void emptyLedgerReturnsEmptyPage() {
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEvidence(anyInt())).thenReturn(List.of());
        IAgentEvidenceAdminCase adminCase = new AgentEvidenceAdminCaseImpl(runtime);

        AgentEvidencePageResponseDTO page = adminCase.list("x", "episode_review", 1, 20);

        assertEquals(0L, page.total());
        assertEquals(0, page.items().size());
        assertEquals(1, page.page());
    }

    @Test
    void extremePageNumberDoesNotOverflowIntoNegativeOffset() {
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEvidence(anyInt())).thenReturn(List.of(
                evidence("ev_1", "ep:proj_1:1", "episode_review", 1L)));
        IAgentEvidenceAdminCase adminCase = new AgentEvidenceAdminCaseImpl(runtime);

        AgentEvidencePageResponseDTO page = adminCase.list(null, null, 100_000_000, 100);

        assertEquals(1L, page.total());
        assertEquals(0, page.items().size());
        assertEquals(100_000_000, page.page());
    }
}
