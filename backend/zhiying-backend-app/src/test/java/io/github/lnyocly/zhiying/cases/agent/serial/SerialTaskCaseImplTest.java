package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.api.agent.dto.EpisodeTaskResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialTasksResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskAdminPageResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.serial.ISerialTaskCase;
import io.github.lnyocly.zhiying.cases.agent.serial.SerialTaskCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Serial aggregation, verdict gate and terminal rollup. */
class SerialTaskCaseImplTest {

    private static GenerationTaskResponseDTO row(String taskId, String shotId, String status,
                                                 String intentKey, int attempts) {
        Instant now = Instant.now();
        return new GenerationTaskResponseDTO("generation-task.v1", taskId, "proj_1", shotId,
                "agnes-video-2.5-flash", status, 1, null, List.of(), null, now, now, now,
                attempts, "agent", intentKey, "user-1");
    }

    private static Map<String, Object> taskView(String status) {
        return Map.of("taskId", "ep:proj_1:2", "status", status, "phase", "media",
                "episodeIndex", 2, "episodeTitle", "EP2", "harnessStatus", "ACTIVE",
                "updatedAtEpochMs", 1L);
    }

    private ISerialTaskCase serial(IGenerationTaskCase generations, AgentRuntimePort runtime) {
        return new SerialTaskCaseImpl(generations, runtime);
    }

    @Test
    void groupsRowsByEpisodeAndMergesTaskView() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listAdmin(eq("proj_1"), any(), any(), anyInt(), anyInt()))
                .thenReturn(new GenerationTaskAdminPageResponseDTO(List.of(
                        row("gen_1", "shot_a", "succeeded", "ep2:ses:w1", 1),
                        row("gen_2", "shot_b", "running", "ep2:ses:w2", 0),
                        row("gen_3", "shot_c", "succeeded", "ep3:ses:w3", 1),
                        row("gen_4", "shot_x", "succeeded", "ses:w9", 1)), 4, 0, 200));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView("running"));
        when(runtime.getEpisodeTask("ep:proj_1:3")).thenReturn(null);

        SerialTasksResponseDTO serial = serial(generations, runtime).listEpisodes("proj_1");

        assertEquals(2, serial.episodeCount());
        assertEquals(0, serial.doneCount());
        EpisodeTaskResponseDTO ep2 = serial.episodes().get(0);
        assertEquals("ep:proj_1:2", ep2.taskId());
        assertEquals("running", ep2.status());
        assertEquals("EP2", ep2.episodeTitle());
        assertEquals(1, ep2.progress().succeeded());
        assertEquals(1, ep2.progress().open());
        assertEquals(2, ep2.progress().total());
        // Untracked episode (no harness task) derives coarsely from rows.
        EpisodeTaskResponseDTO ep3 = serial.episodes().get(1);
        assertEquals("review", ep3.status());
        assertTrue(ep2.evidence().get("shots") instanceof List);
    }

    @Test
    void verdictPassRequiresReviewAndZeroBlockers() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listByIntentNeedle(eq("proj_1"), eq("agent_ep2:"), anyInt()))
                .thenReturn(List.of(row("gen_1", "shot_a", "succeeded", "ep2:ses:w1", 1)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView("review"));
        when(runtime.applyEpisodeEvent(eq("ep:proj_1:2"), eq("verdict_pass"), any()))
                .thenReturn(taskView("done"));

        EpisodeTaskResponseDTO done = serial(generations, runtime).verdict("ep:proj_1:2", true, "ok");

        assertEquals("done", done.status());
        verify(runtime).recordEpisodeEvidence(eq("ep:proj_1:2"), anyString(), any());
    }

    @Test
    void verdictPassBlockedByFailedShots() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listByIntentNeedle(eq("proj_1"), eq("agent_ep2:"), anyInt()))
                .thenReturn(List.of(row("gen_1", "shot_a", "failed", "ep2:ses:w1", 3)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView("review"));

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> serial(generations, runtime).verdict("ep:proj_1:2", true, null));

        assertEquals("EPISODE_NOT_REVIEWABLE", problem.code());
        verify(runtime, never()).applyEpisodeEvent(anyString(), anyString(), any());
    }

    @Test
    void verdictFailReturnsToPlanning() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listByIntentNeedle(eq("proj_1"), eq("agent_ep2:"), anyInt()))
                .thenReturn(List.of(row("gen_1", "shot_a", "failed", "ep2:ses:w1", 3)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView("review"));
        when(runtime.applyEpisodeEvent(eq("ep:proj_1:2"), eq("verdict_fail"), any()))
                .thenReturn(taskView("planning"));

        EpisodeTaskResponseDTO back = serial(generations, runtime).verdict("ep:proj_1:2", false, "redo b");

        assertEquals("planning", back.status());
    }

    @Test
    void verdictOnMissingTaskIs404() {
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getEpisodeTask("ep:proj_1:9")).thenReturn(null);

        ApiProblem problem = assertThrows(ApiProblem.class, () ->
                serial(mock(IGenerationTaskCase.class), runtime).verdict("ep:proj_1:9", true, null));

        assertEquals("EPISODE_NOT_FOUND", problem.code());
    }

    @Test
    void rollupMovesToReviewOnlyWhenAllTerminal() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listByIntentNeedle(eq("proj_1"), eq("agent_ep2:"), anyInt()))
                .thenReturn(List.of(
                        row("gen_1", "shot_a", "succeeded", "ep2:ses:w1", 1),
                        row("gen_2", "shot_b", "failed", "ep2:ses:w2", 3)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView("running"));
        when(runtime.applyEpisodeEvent(eq("ep:proj_1:2"), eq("gen_all_terminal"), any()))
                .thenReturn(taskView("review"));

        serial(generations, runtime).rollupOnTerminal("proj_1", "agent_ep2:ses:w2");

        verify(runtime).applyEpisodeEvent("ep:proj_1:2", "gen_all_terminal", null);
        verify(runtime).recordEpisodeEvidence(eq("ep:proj_1:2"), eq("epreview:ep:proj_1:2"), any());
    }

    @Test
    void rollupSkipsOpenEpisodesAndNonEpisodeKeys() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listByIntentNeedle(eq("proj_1"), eq("agent_ep2:"), anyInt()))
                .thenReturn(List.of(row("gen_1", "shot_a", "running", "ep2:ses:w1", 0)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView("running"));
        ISerialTaskCase serial = serial(generations, runtime);

        serial.rollupOnTerminal("proj_1", "agent_ep2:ses:w1");
        serial.rollupOnTerminal("proj_1", "agent_ses:w9");
        serial.rollupOnTerminal("proj_1", "user-key");

        verify(runtime, never()).applyEpisodeEvent(anyString(), anyString(), any());
    }
}
