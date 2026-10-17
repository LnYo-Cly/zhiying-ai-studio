package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentPendingApprovalPageResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** P2 cross-user pending approval queue. */
class AgentApprovalAdminCaseTest {

    private static AgentRunEntity parked(String runId, String userId, String waitId, String toolName) {
        AgentRunEntity run = new AgentRunEntity();
        run.setId(runId);
        run.setSessionId("ses_" + runId);
        run.setUserId(userId);
        run.setStatus("waiting_approval");
        run.setResultJson("{\"waitId\":\"" + waitId + "\",\"toolName\":\"" + toolName + "\",\"callId\":\"c1\"}");
        run.setStartedAt(Instant.parse("2026-10-17T00:00:00Z"));
        return run;
    }

    @Test
    void listsOnlyWaitingApprovalRunsWithWaitIdentity() {
        AgentRunRepository runs = mock(AgentRunRepository.class);
        when(runs.listByStatus(eq("waiting_approval"), eq(0), anyInt()))
                .thenReturn(List.of(parked("run_1", "user_a", "wait_1", "workspace_propose_ops")));
        when(runs.countByStatus("waiting_approval")).thenReturn(1L);
        AgentApprovalAdminCaseImpl approvals = new AgentApprovalAdminCaseImpl(
                mock(AgentApprovalResolutionRepository.class), runs, new ObjectMapper());

        AgentPendingApprovalPageResponseDTO page = approvals.listPending(1, 20);

        assertEquals(1, page.items().size());
        assertEquals("run_1", page.items().get(0).runId());
        assertEquals("user_a", page.items().get(0).userId());
        assertEquals("wait_1", page.items().get(0).waitId());
        assertEquals("workspace_propose_ops", page.items().get(0).toolName());
        assertEquals(1L, page.total());
        assertEquals(1, page.page());
    }

    @Test
    void toleratesRunsWithoutWaitIdentity() {
        AgentRunEntity bare = new AgentRunEntity();
        bare.setId("run_bare");
        bare.setSessionId("ses");
        bare.setUserId("user_b");
        bare.setStatus("waiting_approval");
        AgentRunRepository runs = mock(AgentRunRepository.class);
        when(runs.listByStatus(eq("waiting_approval"), anyInt(), anyInt())).thenReturn(List.of(bare));
        when(runs.countByStatus("waiting_approval")).thenReturn(1L);
        AgentApprovalAdminCaseImpl approvals = new AgentApprovalAdminCaseImpl(
                mock(AgentApprovalResolutionRepository.class), runs, new ObjectMapper());

        AgentPendingApprovalPageResponseDTO page = approvals.listPending(1, 20);

        assertEquals(1, page.items().size());
        assertEquals(null, page.items().get(0).waitId());
    }
}
