package io.github.lnyocly.zhiying.domain.agent.serial;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Episode-review evidence assembly (P0 section 7). The host builds this from
 * generation rows at REVIEW time; the agent never hand-writes it.
 */
public final class EpisodeEvidenceAssembler {

    private EpisodeEvidenceAssembler() {
    }

    public record ShotEvidence(String shotId, String status, String assetId, int attempts) {
    }

    public record GenerationEvidence(String taskId, String model, Integer credits) {
    }

    /**
     * Assembles the review evidence document. {@code credits} stays null until
     * billing exposes per-task cost; {@code canvasRev} and
     * {@code worldbookRefs} stay empty until the canvas revision and worldbook
     * receipts are tracked host-side (P2).
     */
    public static Map<String, Object> assemble(String episodeTaskId,
                                               List<ShotEvidence> shots,
                                               List<GenerationEvidence> generations,
                                               List<String> worldbookRefs,
                                               Integer canvasRev) {
        if (SerialTaskPolicy.parseEpisodeTaskId(episodeTaskId) == null) {
            throw new IllegalArgumentException("not an episode task id: " + episodeTaskId);
        }
        List<Map<String, Object>> shotViews = new ArrayList<>();
        if (shots != null) {
            for (ShotEvidence shot : shots) {
                Map<String, Object> view = new LinkedHashMap<>();
                view.put("shotId", shot.shotId());
                view.put("status", shot.status());
                view.put("assetId", shot.assetId());
                view.put("attempts", shot.attempts());
                shotViews.add(view);
            }
        }
        List<Map<String, Object>> generationViews = new ArrayList<>();
        if (generations != null) {
            for (GenerationEvidence generation : generations) {
                Map<String, Object> view = new LinkedHashMap<>();
                view.put("taskId", generation.taskId());
                view.put("model", generation.model());
                view.put("credits", generation.credits());
                generationViews.add(view);
            }
        }
        Map<String, Object> evidence = new LinkedHashMap<>();
        evidence.put("episodeTaskId", episodeTaskId);
        evidence.put("shots", shotViews);
        evidence.put("generations", generationViews);
        evidence.put("worldbookRefs", worldbookRefs == null ? List.of() : List.copyOf(worldbookRefs));
        evidence.put("canvasRev", canvasRev);
        return evidence;
    }
}
