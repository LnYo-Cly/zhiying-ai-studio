package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentApprovalResolutionPageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentPendingApprovalPageResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.AgentTracePageResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentReplayPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentTraceRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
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

    @Test
    void extremePageNumberDoesNotOverflowIntoNegativeOffset() {
        AgentApprovalResolutionRepository resolutions = mock(AgentApprovalResolutionRepository.class);
        AgentRunRepository runs = mock(AgentRunRepository.class);
        when(resolutions.count(null, null, null, null)).thenReturn(3L);
        when(runs.countByStatus("waiting_approval")).thenReturn(2L);
        AgentApprovalAdminCaseImpl approvals = new AgentApprovalAdminCaseImpl(resolutions, runs, new ObjectMapper());

        AgentApprovalResolutionPageResponseDTO resPage = approvals.listResolutions(
                null, null, null, null, Integer.MAX_VALUE, 20);
        assertTrue(resPage.items().isEmpty());
        assertEquals(3L, resPage.total());
        verify(resolutions, never()).list(any(), any(), any(), any(), anyInt(), anyInt());

        AgentPendingApprovalPageResponseDTO pendingPage = approvals.listPending(Integer.MAX_VALUE, 20);
        assertTrue(pendingPage.items().isEmpty());
        assertEquals(2L, pendingPage.total());
        verify(runs, never()).listByStatus(any(), anyInt(), anyInt());

        AgentTraceRepository traces = mock(AgentTraceRepository.class);
        when(traces.countRoots(null, null, null, null, false, null, null)).thenReturn(5L);
        AgentTraceAdminCaseImpl traceAdmin = new AgentTraceAdminCaseImpl(
                traces, mock(AgentReplayPort.class), new ObjectMapper());
        AgentTracePageResponseDTO tracePage = traceAdmin.list(
                null, null, null, null, false, null, null, Integer.MAX_VALUE, 20);
        assertTrue(tracePage.items().isEmpty());
        assertEquals(5L, tracePage.total());
        verify(traces, never()).listRoots(any(), any(), any(), any(), anyBoolean(), any(), any(), anyInt(), anyInt());
    }
}
