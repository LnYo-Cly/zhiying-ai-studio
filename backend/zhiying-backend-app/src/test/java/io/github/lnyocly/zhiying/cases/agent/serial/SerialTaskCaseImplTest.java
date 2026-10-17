package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.api.agent.dto.EpisodeTaskResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialTasksResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Instant;
import java.util.LinkedHashMap;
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
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Season aggregation (P2), fan-out, crash-window recovery, verdict gate and rollup. */
class SerialTaskCaseImplTest {

    private static GenerationTaskResponseDTO row(String taskId, String shotId, String status,
                                                 String intentKey, int attempts) {
        return row(taskId, shotId, status, intentKey, attempts, "agent");
    }

    private static GenerationTaskResponseDTO row(String taskId, String shotId, String status,
                                                 String intentKey, int attempts, String origin) {
        return row(taskId, shotId, status, intentKey, attempts, origin, Instant.now());
    }

    private static GenerationTaskResponseDTO row(String taskId, String shotId, String status,
                                                 String intentKey, int attempts, String origin,
                                                 Instant createdAt) {
        return new GenerationTaskResponseDTO("generation-task.v1", taskId, "proj_1", shotId,
                "agnes-video-2.5-flash", status, 1, null, List.of(), null, createdAt, createdAt, createdAt,
                attempts, origin, intentKey, "user-1");
    }

    private static Map<String, Object> taskView(int index, String status) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("taskId", "ep:proj_1:" + index);
        view.put("status", status);
        view.put("phase", "media");
        view.put("episodeIndex", index);
        view.put("episodeTitle", "EP" + index);
        view.put("harnessStatus", "ACTIVE");
        view.put("updatedAtEpochMs", 1L);
        return view;
    }

    private ISerialTaskCase serial(IGenerationTaskCase generations, AgentRuntimePort runtime) {
        return new SerialTaskCaseImpl(generations, runtime);
    }

    @Test
    void groupsRowsByEpisodeAndMergesTaskView() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listEpisodeShots(eq("proj_1"), anyInt()))
                .thenReturn(List.of(
                        row("gen_1", "shot_a", "succeeded", "ep2:ses:w1", 1),
                        row("gen_2", "shot_b", "running", "ep2:ses:w2", 0),
                        row("gen_3", "shot_c", "succeeded", "ep3:ses:w3", 1),
                        row("gen_4", "shot_x", "succeeded", "ses:w9", 1)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks("proj_1")).thenReturn(List.of(taskView(2, "running")));

        SerialTasksResponseDTO season = serial(generations, runtime).listEpisodes("proj_1");

        assertEquals(2, season.episodeCount());
        assertEquals(0, season.doneCount());
        EpisodeTaskResponseDTO ep2 = season.episodes().get(0);
        assertEquals("ep:proj_1:2", ep2.taskId());
        assertEquals("running", ep2.status());
        assertEquals("EP2", ep2.episodeTitle());
        assertEquals(1, ep2.progress().succeeded());
        assertEquals(1, ep2.progress().open());
        assertEquals(2, ep2.progress().total());
        // Untracked episode (no harness task) derives coarsely from rows.
        assertEquals("review", season.episodes().get(1).status());
        assertTrue(ep2.evidence().get("shots") instanceof List);
    }

    @Test
    void episodeWithoutGenerationsStillAppears() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listEpisodeShots(eq("proj_1"), anyInt())).thenReturn(List.of());
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks("proj_1"))
                .thenReturn(List.of(taskView(1, "open"), taskView(2, "planning")));

        SerialTasksResponseDTO season = serial(generations, runtime).listEpisodes("proj_1");

        assertEquals(2, season.episodeCount());
        assertEquals("open", season.episodes().get(0).status());
        assertEquals("planning", season.episodes().get(1).status());
    }

    @Test
    void replayCollapsesOntoOriginalShot() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listEpisodeShots(eq("proj_1"), anyInt()))
                .thenReturn(List.of(
                        row("gen_old", "shot_a", "failed", "ep2:ses:w1", 3, "agent",
                                Instant.parse("2026-10-17T00:00:00Z")),
                        row("gen_new", "shot_replay_a", "succeeded", "replay_agent_ep2:ses:w1", 1, "replay",
                                Instant.parse("2026-10-17T00:05:00Z"))));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks("proj_1")).thenReturn(List.of(taskView(2, "review")));

        EpisodeTaskResponseDTO ep2 = serial(generations, runtime).listEpisodes("proj_1").episodes().get(0);

        assertEquals(1, ep2.progress().total(), "a replay must not count as a second shot");
        assertEquals(1, ep2.progress().succeeded());
        assertEquals(0, ep2.progress().failed());
    }

    @Test
    void fanOutIsIdempotentAndValidates() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listEpisodeShots(eq("proj_1"), anyInt())).thenReturn(List.of());
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks("proj_1"))
                .thenReturn(List.of(taskView(1, "open"), taskView(2, "open")));
        ISerialTaskCase serial = serial(generations, runtime);

        List<Map<String, Object>> episodes = List.of(
                Map.of("index", 1, "title", "第一集"), Map.of("index", 2));
        serial.fanOut("proj_1", null, episodes, "ses_1");
        serial.fanOut("proj_1", null, episodes, "ses_1");

        verify(runtime, times(4)).ensureEpisodeTask(eq("proj_1"), anyInt(), any(), any(), eq("ses_1"));
        assertEquals(2, serial.fanOut("proj_1", null, episodes, "ses_1").episodeCount());
    }

    @Test
    void fanOutRejectsBadDeclarations() {
        ISerialTaskCase serial = serial(mock(IGenerationTaskCase.class), mock(AgentRuntimePort.class));

        assertEquals("SERIAL_EPISODES_REQUIRED", assertThrows(ApiProblem.class,
                () -> serial.fanOut("proj_1", null, List.of(), "s")).code());
        assertEquals("SERIAL_EPISODE_INVALID", assertThrows(ApiProblem.class,
                () -> serial.fanOut("proj_1", null, List.of(Map.of("index", 0)), "s")).code());
        assertEquals("SERIAL_EPISODE_DUPLICATE", assertThrows(ApiProblem.class,
                () -> serial.fanOut("proj_1", null, List.of(Map.of("index", 1), Map.of("index", 1)), "s")).code());
        assertEquals("SERIAL_EPISODES_TOO_MANY", assertThrows(ApiProblem.class,
                () -> serial.fanOut("proj_1", null,
                        java.util.stream.IntStream.rangeClosed(1, 61)
                                .mapToObj(i -> Map.<String, Object>of("index", i)).toList(), "s")).code());
    }

    @Test
    void seasonProgressExposesCurrentEpisode() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listEpisodeShots(eq("proj_1"), anyInt())).thenReturn(List.of());
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks("proj_1"))
                .thenReturn(List.of(taskView(1, "done"), taskView(2, "running"), taskView(3, "open")));
        SerialTaskCaseImpl serial = new SerialTaskCaseImpl(generations, runtime);

        Map<String, Object> progress = serial.seasonProgress("proj_1");

        assertEquals(3, progress.get("episodeCount"));
        assertEquals(1, progress.get("doneCount"));
        assertEquals(2, progress.get("currentIndex"));
        assertTrue(progress.get("episodes") instanceof List);
    }

    @Test
    void recoverRollsUpRunningEpisodeWithAllTerminalGenerations() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listByIntentNeedle(eq("proj_1"), eq("agent_ep2:"), anyInt()))
                .thenReturn(List.of(
                        row("gen_1", "shot_a", "succeeded", "ep2:ses:w1", 1),
                        row("gen_2", "shot_b", "failed", "ep2:ses:w2", 3)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks(null)).thenReturn(List.of(taskView(2, "running")));
        when(runtime.applyEpisodeEvent("ep:proj_1:2", "gen_all_terminal", null))
                .thenReturn(taskView(2, "review"));
        SerialTaskCaseImpl serial = new SerialTaskCaseImpl(generations, runtime);

        assertEquals(1, serial.recover());
        verify(runtime).recordEpisodeEvidence(eq("ep:proj_1:2"), eq("epreview:ep:proj_1:2"), any());
    }

    @Test
    void recoverRegressesReviewEpisodeWithNewWorkAndSkipsOpenOnes() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listByIntentNeedle(eq("proj_1"), eq("agent_ep2:"), anyInt()))
                .thenReturn(List.of(row("gen_1", "shot_a", "running", "ep2:ses:w1", 0)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks(null)).thenReturn(List.of(taskView(2, "review"), taskView(3, "open")));
        SerialTaskCaseImpl serial = new SerialTaskCaseImpl(generations, runtime);

        assertEquals(1, serial.recover());
        verify(runtime).applyEpisodeEvent("ep:proj_1:2", "gen_started", null);
        verify(runtime, never()).applyEpisodeEvent(eq("ep:proj_1:3"), anyString(), any());
    }

    @Test
    void verdictPassRequiresReviewAndZeroBlockers() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listByIntentNeedle(eq("proj_1"), eq("agent_ep2:"), anyInt()))
                .thenReturn(List.of(row("gen_1", "shot_a", "succeeded", "ep2:ses:w1", 1)));
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView(2, "review"));
        when(runtime.applyEpisodeEvent(eq("ep:proj_1:2"), eq("verdict_pass"), any()))
                .thenReturn(taskView(2, "done"));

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
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView(2, "review"));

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
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView(2, "review"));
        when(runtime.applyEpisodeEvent(eq("ep:proj_1:2"), eq("verdict_fail"), any()))
                .thenReturn(taskView(2, "planning"));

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
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView(2, "running"));
        when(runtime.applyEpisodeEvent(eq("ep:proj_1:2"), eq("gen_all_terminal"), any()))
                .thenReturn(taskView(2, "review"));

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
        when(runtime.getEpisodeTask("ep:proj_1:2")).thenReturn(taskView(2, "running"));
        ISerialTaskCase serial = serial(generations, runtime);

        serial.rollupOnTerminal("proj_1", "agent_ep2:ses:w1");
        serial.rollupOnTerminal("proj_1", "agent_ses:w9");
        serial.rollupOnTerminal("proj_1", "user-key");

        verify(runtime, never()).applyEpisodeEvent(anyString(), anyString(), any());
    }

    @Test
    @SuppressWarnings("unchecked")
    void fanOutWithSeasonCreatesSeasonTaskAndBriefs() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listEpisodeShots(eq("proj_1"), anyInt())).thenReturn(List.of());
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks("proj_1")).thenReturn(List.of());
        ISerialTaskCase serial = serial(generations, runtime);

        Map<String, Object> season = Map.of("title", "甜宠一季", "requirement", "做一季甜宠漫剧",
                "plan", "都市甜宠/24集/竖屏");
        serial.fanOut("proj_1", season, List.of(
                Map.of("index", 1, "title", "天台", "brief", "女主天台重逢"),
                Map.of("index", 2, "title", "失忆", "brief", "男主假装失忆")), "ses_1");

        ArgumentCaptor<Map<String, Object>> seasonCaptor = ArgumentCaptor.forClass(Map.class);
        verify(runtime).ensureSeasonTask(eq("proj_1"), seasonCaptor.capture(), eq("ses_1"));
        assertEquals("做一季甜宠漫剧", seasonCaptor.getValue().get("requirement"));
        assertEquals(2, seasonCaptor.getValue().get("episodeCount"));
        verify(runtime).ensureEpisodeTask("proj_1", 1, "天台", "女主天台重逢", "ses_1");
        verify(runtime).ensureEpisodeTask("proj_1", 2, "失忆", "男主假装失忆", "ses_1");
    }

    @Test
    void fanOutWithoutSeasonKeepsP2Behavior() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listEpisodeShots(eq("proj_1"), anyInt())).thenReturn(List.of());
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.listEpisodeTasks("proj_1")).thenReturn(List.of());
        ISerialTaskCase serial = serial(generations, runtime);

        serial.fanOut("proj_1", null, List.of(Map.of("index", 1, "title", "第一集")), "ses_1");

        verify(runtime, never()).ensureSeasonTask(any(), any(), any());
        verify(runtime).ensureEpisodeTask("proj_1", 1, "第一集", null, "ses_1");
    }

    @Test
    void fanOutValidatesSeasonPlanAndBriefs() {
        ISerialTaskCase serial = serial(mock(IGenerationTaskCase.class), mock(AgentRuntimePort.class));
        Map<String, Object> season = Map.of("title", "季", "requirement", "做个漫剧");

        assertEquals("SERIAL_EPISODE_BRIEF_REQUIRED", assertThrows(ApiProblem.class,
                () -> serial.fanOut("proj_1", season, List.of(Map.of("index", 1)), "s")).code());
        assertEquals("SERIAL_SEASON_REQUIREMENT_REQUIRED", assertThrows(ApiProblem.class,
                () -> serial.fanOut("proj_1", Map.of("title", "x"),
                        List.of(Map.of("index", 1, "brief", "b")), "s")).code());
        String longBrief = "一".repeat(601);
        assertEquals("SERIAL_EPISODE_BRIEF_TOO_LONG", assertThrows(ApiProblem.class,
                () -> serial.fanOut("proj_1", season,
                        List.of(Map.of("index", 1, "brief", longBrief)), "s")).code());
    }

    @Test
    void seasonViewAndScopeIntoAggregates() {
        IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
        when(generations.listEpisodeShots(eq("proj_1"), anyInt())).thenReturn(List.of());
        AgentRuntimePort runtime = mock(AgentRuntimePort.class);
        when(runtime.getSeasonTask("proj_1")).thenReturn(Map.of("taskId", "serial:proj_1",
                "projectId", "proj_1", "title", "甜宠一季", "requirement", "做一季甜宠漫剧",
                "plan", "都市甜宠", "episodeCount", 2));
        Map<String, Object> view = taskView(1, "open");
        view.put("episodeBrief", "女主天台重逢");
        when(runtime.listEpisodeTasks("proj_1")).thenReturn(List.of(view));

        SerialTasksResponseDTO season = serial(generations, runtime).listEpisodes("proj_1");
        assertEquals("做一季甜宠漫剧", season.season().requirement());
        assertEquals("女主天台重逢", season.episodes().get(0).episodeBrief());

        Map<String, Object> progress = ((SerialTaskCaseImpl) serial(generations, runtime)).seasonProgress("proj_1");
        assertTrue(progress.get("season") instanceof io.github.lnyocly.zhiying.api.agent.dto.SerialSeasonResponseDTO);
        assertEquals("女主天台重逢",
                ((List<Map<String, Object>>) progress.get("episodes")).get(0).get("brief"));
    }
}
