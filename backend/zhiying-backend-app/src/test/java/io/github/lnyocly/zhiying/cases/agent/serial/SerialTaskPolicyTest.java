package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.domain.agent.serial.EpisodeStatus;
import io.github.lnyocly.zhiying.domain.agent.serial.SerialTaskPolicy;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Episode-task id rules, state machine, phase derivation and review gate. */
class SerialTaskPolicyTest {

    @Test
    void formatsAndParsesEpisodeTaskId() {
        assertEquals("ep:proj_1:3", SerialTaskPolicy.episodeTaskId("proj_1", 3));
        SerialTaskPolicy.EpisodeRef ref = SerialTaskPolicy.parseEpisodeTaskId("ep:proj_1:3");
        assertEquals("proj_1", ref.projectId());
        assertEquals(3, ref.episodeIndex());
    }

    @Test
    void rejectsMalformedTaskIds() {
        assertNull(SerialTaskPolicy.parseEpisodeTaskId(null));
        assertNull(SerialTaskPolicy.parseEpisodeTaskId("studio:ses_1"));
        assertNull(SerialTaskPolicy.parseEpisodeTaskId("ep:proj"));
        assertNull(SerialTaskPolicy.parseEpisodeTaskId("ep:proj:0"));
        assertNull(SerialTaskPolicy.parseEpisodeTaskId("ep:proj:x"));
        assertThrows(IllegalArgumentException.class, () -> SerialTaskPolicy.episodeTaskId(" ", 1));
        assertThrows(IllegalArgumentException.class, () -> SerialTaskPolicy.episodeTaskId("p", 0));
    }

    @Test
    void runsHappyPathToDone() {
        EpisodeStatus status = EpisodeStatus.OPEN;
        status = SerialTaskPolicy.transition(status, SerialTaskPolicy.EVENT_PROPOSE_RECEIVED);
        assertEquals(EpisodeStatus.PLANNING, status);
        status = SerialTaskPolicy.transition(status, SerialTaskPolicy.EVENT_OPS_APPROVED);
        assertEquals(EpisodeStatus.QUEUED, status);
        status = SerialTaskPolicy.transition(status, SerialTaskPolicy.EVENT_GEN_STARTED);
        assertEquals(EpisodeStatus.RUNNING, status);
        status = SerialTaskPolicy.transition(status, SerialTaskPolicy.EVENT_GEN_ALL_TERMINAL);
        assertEquals(EpisodeStatus.REVIEW, status);
        status = SerialTaskPolicy.transition(status, SerialTaskPolicy.EVENT_VERDICT_PASS);
        assertEquals(EpisodeStatus.DONE, status);
    }

    @Test
    void verdictIsAHardGate() {
        assertThrows(IllegalStateException.class, () -> SerialTaskPolicy.transition(
                EpisodeStatus.RUNNING, SerialTaskPolicy.EVENT_VERDICT_PASS));
        assertThrows(IllegalStateException.class, () -> SerialTaskPolicy.transition(
                EpisodeStatus.DONE, SerialTaskPolicy.EVENT_VERDICT_FAIL));
        assertThrows(IllegalArgumentException.class, () -> SerialTaskPolicy.transition(
                EpisodeStatus.OPEN, "nope"));
    }

    @Test
    void rollupEventsAreIdempotentAndRegressOnNewWork() {
        // Concurrent terminal rollups: the second is a no-op, never an error.
        assertEquals(EpisodeStatus.REVIEW, SerialTaskPolicy.transition(
                EpisodeStatus.REVIEW, SerialTaskPolicy.EVENT_GEN_ALL_TERMINAL));
        // Replay creates fresh work while the episode waits for review: back to RUNNING.
        assertEquals(EpisodeStatus.RUNNING, SerialTaskPolicy.transition(
                EpisodeStatus.REVIEW, SerialTaskPolicy.EVENT_GEN_STARTED));
        // Terminal episodes stay terminal on cancel.
        assertEquals(EpisodeStatus.DONE, SerialTaskPolicy.transition(
                EpisodeStatus.DONE, SerialTaskPolicy.EVENT_CANCEL));
    }

    @Test
    void derivesPhaseAndHarnessMirror() {
        assertEquals("plan", SerialTaskPolicy.derivePhase(EpisodeStatus.OPEN).value());
        assertEquals("canvas", SerialTaskPolicy.derivePhase(EpisodeStatus.QUEUED).value());
        assertEquals("media", SerialTaskPolicy.derivePhase(EpisodeStatus.RUNNING).value());
        assertEquals("review", SerialTaskPolicy.derivePhase(EpisodeStatus.REVIEW).value());
        assertEquals("PLANNED", SerialTaskPolicy.toHarnessStatus(EpisodeStatus.OPEN));
        assertEquals("ACTIVE", SerialTaskPolicy.toHarnessStatus(EpisodeStatus.RUNNING));
        assertEquals("IN_REVIEW", SerialTaskPolicy.toHarnessStatus(EpisodeStatus.REVIEW));
        assertEquals("DONE", SerialTaskPolicy.toHarnessStatus(EpisodeStatus.DONE));
    }

    @Test
    void mergesEventMetadata() {
        Map<String, Object> merged = SerialTaskPolicy.metadataAfter(
                Map.of(SerialTaskPolicy.META_EPISODE_INDEX, 2),
                EpisodeStatus.RUNNING, Map.of(SerialTaskPolicy.META_SHOT_COUNT, 8));
        assertEquals("running", merged.get(SerialTaskPolicy.META_EPISODE_STATUS));
        assertEquals("media", merged.get(SerialTaskPolicy.META_EPISODE_PHASE));
        assertEquals(2, merged.get(SerialTaskPolicy.META_EPISODE_INDEX));
        assertEquals(8, merged.get(SerialTaskPolicy.META_SHOT_COUNT));
        assertEquals(EpisodeStatus.RUNNING, SerialTaskPolicy.statusFromMetadata(merged));
        assertEquals(EpisodeStatus.OPEN, SerialTaskPolicy.statusFromMetadata(Map.of()));
    }

    @Test
    void verdictGateBlocksOpenAndFailedShots() {
        assertTrue(SerialTaskPolicy.verdictBlockers(0, 0).isEmpty());
        List<String> blockers = SerialTaskPolicy.verdictBlockers(1, 2);
        assertEquals(2, blockers.size());
    }

    @Test
    void namesIntentKeys() {
        assertEquals("ep3:ses_1:w_1", SerialTaskPolicy.episodeIntentKey(3, "ses_1", "w_1"));
        assertEquals(3, SerialTaskPolicy.parseEpisodeIndex("ep3:ses_1:w_1"));
        assertEquals(3, SerialTaskPolicy.parseEpisodeIndex("agent_ep3:ses_1:w_1"));
        assertEquals(3, SerialTaskPolicy.parseEpisodeIndex("replay_agent_ep3:ses_1:w_1"));
        assertNull(SerialTaskPolicy.parseEpisodeIndex("ses_1:w_1"));
        assertEquals("agent_ep3:", SerialTaskPolicy.episodeIntentNeedle(3));
    }

    @Test
    void canonicalIntentKeyStripsReplayAndAgentPrefixes() {
        assertEquals("ep2:ses:w1", SerialTaskPolicy.canonicalIntentKey("agent_ep2:ses:w1"));
        assertEquals("ep2:ses:w1", SerialTaskPolicy.canonicalIntentKey("replay_agent_ep2:ses:w1"));
        assertEquals("ep2:ses:w1", SerialTaskPolicy.canonicalIntentKey("replay_replay_agent_ep2:ses:w1"));
        assertEquals("ep2:ses:w1", SerialTaskPolicy.canonicalIntentKey("ep2:ses:w1"));
        assertNull(SerialTaskPolicy.canonicalIntentKey(null));
    }

    @Test
    void derivesSeasonCurrentEpisodeAndSummary() {
        Map<Integer, EpisodeStatus> byIndex = new java.util.TreeMap<>();
        byIndex.put(1, EpisodeStatus.DONE);
        byIndex.put(2, EpisodeStatus.RUNNING);
        byIndex.put(3, EpisodeStatus.OPEN);
        byIndex.put(4, EpisodeStatus.CANCELLED);

        assertEquals(2, SerialTaskPolicy.currentEpisodeIndex(byIndex));
        Map<String, Object> summary = SerialTaskPolicy.seasonSummary(byIndex);
        assertEquals(4, summary.get("episodeCount"));
        assertEquals(1, summary.get("doneCount"));
        assertEquals(2, summary.get("currentIndex"));

        Map<Integer, EpisodeStatus> allDone = new java.util.TreeMap<>();
        allDone.put(1, EpisodeStatus.DONE);
        assertNull(SerialTaskPolicy.currentEpisodeIndex(allDone));
    }
}
