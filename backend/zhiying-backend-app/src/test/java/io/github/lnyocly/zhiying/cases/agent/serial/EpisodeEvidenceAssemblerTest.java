package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.domain.agent.serial.EpisodeEvidenceAssembler;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Review evidence matches the P0 section 7 document shape. */
class EpisodeEvidenceAssemblerTest {

    @Test
    void assemblesEvidenceDocument() {
        Map<String, Object> evidence = EpisodeEvidenceAssembler.assemble(
                "ep:proj_1:2",
                List.of(new EpisodeEvidenceAssembler.ShotEvidence("shot_a", "succeeded", "asset_1", 1),
                        new EpisodeEvidenceAssembler.ShotEvidence("shot_b", "failed", null, 3)),
                List.of(new EpisodeEvidenceAssembler.GenerationEvidence("gen_1", "agnes-video-2.5-flash", null)),
                List.of("entry:char_1"),
                null);
        assertEquals("ep:proj_1:2", evidence.get("episodeTaskId"));
        assertEquals(2, ((List<?>) evidence.get("shots")).size());
        assertEquals(1, ((List<?>) evidence.get("generations")).size());
        assertEquals(List.of("entry:char_1"), evidence.get("worldbookRefs"));
        assertNull(evidence.get("canvasRev"));
        Map<?, ?> firstShot = (Map<?, ?>) ((List<?>) evidence.get("shots")).get(0);
        assertEquals(Map.of("shotId", "shot_a", "status", "succeeded", "assetId", "asset_1", "attempts", 1),
                Map.copyOf(firstShot));
    }

    @Test
    void toleratesEmptyInputs() {
        Map<String, Object> evidence = EpisodeEvidenceAssembler.assemble("ep:proj_1:1", null, null, null, 7);
        assertTrue(((List<?>) evidence.get("shots")).isEmpty());
        assertTrue(((List<?>) evidence.get("generations")).isEmpty());
        assertTrue(((List<?>) evidence.get("worldbookRefs")).isEmpty());
        assertEquals(7, evidence.get("canvasRev"));
    }

    @Test
    void rejectsNonEpisodeTaskId() {
        assertThrows(IllegalArgumentException.class, () -> EpisodeEvidenceAssembler.assemble(
                "studio:ses_1", List.of(), List.of(), List.of(), null));
    }
}
