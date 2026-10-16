package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.api.agent.dto.EpisodeTaskResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialTasksResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationCandidateResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.serial.EpisodeEvidenceAssembler;
import io.github.lnyocly.zhiying.domain.agent.serial.SerialTaskPolicy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/**
 * Serial/episode orchestration: generation rows grouped by episode intent
 * segment, merged with the harness episode-task view. P1 serves one project at
 * a time (200-row grouping window; P2 adds a dedicated group-by query).
 */
@Service
public class SerialTaskCaseImpl implements ISerialTaskCase {

    private static final Set<String> TERMINAL = Set.of("succeeded", "failed", "cancelled");

    private final IGenerationTaskCase generationTasks;
    private final AgentRuntimePort runtime;

    public SerialTaskCaseImpl(IGenerationTaskCase generationTasks, AgentRuntimePort runtime) {
        this.generationTasks = generationTasks;
        this.runtime = runtime;
    }

    @Override
    public SerialTasksResponseDTO listEpisodes(String projectId) {
        if (projectId == null || projectId.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "SERIAL_PROJECT_REQUIRED", "projectId is required", false);
        }
        Map<Integer, List<GenerationTaskResponseDTO>> grouped = new TreeMap<>();
        for (GenerationTaskResponseDTO row
                : generationTasks.listAdmin(projectId.strip(), null, null, 200, 0).items()) {
            Integer index = SerialTaskPolicy.parseEpisodeIndex(row.intentKey());
            if (index != null) {
                grouped.computeIfAbsent(index, key -> new ArrayList<>()).add(row);
            }
        }
        List<EpisodeTaskResponseDTO> episodes = new ArrayList<>();
        for (Map.Entry<Integer, List<GenerationTaskResponseDTO>> entry : grouped.entrySet()) {
            episodes.add(assemble(projectId.strip(), entry.getKey(), entry.getValue(),
                    runtime.getEpisodeTask(SerialTaskPolicy.episodeTaskId(projectId.strip(), entry.getKey()))));
        }
        long done = episodes.stream().filter(episode -> "done".equals(episode.status())).count();
        return new SerialTasksResponseDTO(projectId.strip(), episodes.size(), (int) done, episodes);
    }

    @Override
    public EpisodeTaskResponseDTO verdict(String episodeTaskId, boolean approved, String note) {
        SerialTaskPolicy.EpisodeRef ref = SerialTaskPolicy.parseEpisodeTaskId(episodeTaskId);
        if (ref == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "EPISODE_NOT_FOUND",
                    "not an episode task: " + episodeTaskId, false);
        }
        Map<String, Object> view = runtime.getEpisodeTask(episodeTaskId);
        if (view == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "EPISODE_NOT_FOUND",
                    "episode task not found: " + episodeTaskId, false);
        }
        if (!"review".equals(view.get("status"))) {
            throw new ApiProblem(HttpStatus.CONFLICT, "EPISODE_NOT_IN_REVIEW",
                    "verdict requires REVIEW, current: " + view.get("status"), false);
        }
        List<GenerationTaskResponseDTO> rows = generationTasks.listByIntentNeedle(
                ref.projectId(), SerialTaskPolicy.episodeIntentNeedle(ref.episodeIndex()), 500);
        List<EpisodeEvidenceAssembler.ShotEvidence> shots = collapseShots(rows);
        long failed = shots.stream().filter(shot -> "failed".equals(shot.status())).count();
        long open = shots.stream().filter(shot -> !TERMINAL.contains(shot.status())).count();
        if (approved) {
            List<String> blockers = SerialTaskPolicy.verdictBlockers(failed, open);
            if (!blockers.isEmpty()) {
                throw new ApiProblem(HttpStatus.CONFLICT, "EPISODE_NOT_REVIEWABLE",
                        String.join("; ", blockers), false);
            }
        }
        Map<String, Object> evidence = assembleEvidence(episodeTaskId, rows, shots);
        runtime.recordEpisodeEvidence(episodeTaskId,
                "epverdict:" + episodeTaskId + ":" + System.currentTimeMillis(), evidence);
        Map<String, Object> patch = new HashMap<>();
        patch.put(SerialTaskPolicy.META_VERDICT_NOTE, note == null || note.isBlank() ? null : note.strip());
        Map<String, Object> updated;
        try {
            updated = runtime.applyEpisodeEvent(episodeTaskId,
                    approved ? SerialTaskPolicy.EVENT_VERDICT_PASS : SerialTaskPolicy.EVENT_VERDICT_FAIL, patch);
        } catch (IllegalStateException gate) {
            throw new ApiProblem(HttpStatus.CONFLICT, "EPISODE_NOT_IN_REVIEW", gate.getMessage(), false);
        }
        return assemble(ref.projectId(), ref.episodeIndex(), rows, updated, evidence);
    }

    @Override
    public void rollupOnTerminal(String projectId, String idempotencyKey) {
        Integer index = SerialTaskPolicy.parseEpisodeIndex(idempotencyKey);
        if (index == null || projectId == null || projectId.isBlank()) {
            return;
        }
        String episodeTaskId = SerialTaskPolicy.episodeTaskId(projectId.strip(), index);
        Map<String, Object> view = runtime.getEpisodeTask(episodeTaskId);
        if (view == null || "review".equals(view.get("status"))
                || "done".equals(view.get("status")) || "cancelled".equals(view.get("status"))) {
            return;
        }
        List<GenerationTaskResponseDTO> rows = generationTasks.listByIntentNeedle(
                projectId.strip(), SerialTaskPolicy.episodeIntentNeedle(index), 500);
        if (rows.isEmpty() || rows.stream().anyMatch(row -> !TERMINAL.contains(row.status()))) {
            return;
        }
        Map<String, Object> updated = runtime.applyEpisodeEvent(
                episodeTaskId, SerialTaskPolicy.EVENT_GEN_ALL_TERMINAL, null);
        if (!"review".equals(updated.get("status"))) {
            return;
        }
        runtime.recordEpisodeEvidence(episodeTaskId, "epreview:" + episodeTaskId,
                assembleEvidence(episodeTaskId, rows, collapseShots(rows)));
    }

    private EpisodeTaskResponseDTO assemble(String projectId, int episodeIndex,
                                            List<GenerationTaskResponseDTO> rows,
                                            Map<String, Object> view) {
        List<EpisodeEvidenceAssembler.ShotEvidence> shots = collapseShots(rows);
        return assemble(projectId, episodeIndex, rows, view,
                assembleEvidence(SerialTaskPolicy.episodeTaskId(projectId, episodeIndex), rows, shots));
    }

    private EpisodeTaskResponseDTO assemble(String projectId, int episodeIndex,
                                            List<GenerationTaskResponseDTO> rows,
                                            Map<String, Object> view,
                                            Map<String, Object> evidence) {
        List<EpisodeEvidenceAssembler.ShotEvidence> shots = collapseShots(rows);
        // Progress counts live shots only: cancelled ones are intentionally dropped
        // (still listed in evidence for audit, ignored by the verdict gate too).
        List<EpisodeEvidenceAssembler.ShotEvidence> live = shots.stream()
                .filter(shot -> !"cancelled".equals(shot.status())).toList();
        long succeeded = live.stream().filter(shot -> "succeeded".equals(shot.status())).count();
        long failed = live.stream().filter(shot -> "failed".equals(shot.status())).count();
        long open = live.size() - succeeded - failed;
        String status;
        String phase;
        String title = null;
        Integer shotCount = null;
        String verdictNote = null;
        String harnessStatus = null;
        Long updatedAt = null;
        if (view != null) {
            status = String.valueOf(view.getOrDefault("status", "open"));
            phase = String.valueOf(view.getOrDefault("phase", "plan"));
            title = strOrNull(view.get("episodeTitle"));
            shotCount = intOrNull(view.get("shotCount"));
            verdictNote = strOrNull(view.get("verdictNote"));
            harnessStatus = strOrNull(view.get("harnessStatus"));
            updatedAt = longOrNull(view.get("updatedAtEpochMs"));
        } else {
            // Generations without a propose-declared task (legacy/untracked): derive coarsely.
            status = open == 0 && !live.isEmpty() ? "review" : "running";
            phase = "review".equals(status) ? "review" : "media";
        }
        return new EpisodeTaskResponseDTO(
                SerialTaskPolicy.episodeTaskId(projectId, episodeIndex), projectId, episodeIndex, title,
                status, phase, shotCount,
                new EpisodeTaskResponseDTO.EpisodeProgressDTO((int) succeeded, (int) failed,
                        (int) open, live.size()),
                verdictNote, harnessStatus, updatedAt, evidence);
    }

    private Map<String, Object> assembleEvidence(String episodeTaskId, List<GenerationTaskResponseDTO> rows,
                                                 List<EpisodeEvidenceAssembler.ShotEvidence> shots) {
        List<EpisodeEvidenceAssembler.GenerationEvidence> generations = new ArrayList<>();
        for (GenerationTaskResponseDTO row : rows) {
            generations.add(new EpisodeEvidenceAssembler.GenerationEvidence(
                    row.taskId(), row.model(), null));
        }
        return EpisodeEvidenceAssembler.assemble(episodeTaskId, shots, generations, List.of(), null);
    }

    /**
     * Collapses generation rows by shotId, newest row winning regardless of the
     * caller's sort order (admin list is newest-first, needle list oldest-first).
     */
    private List<EpisodeEvidenceAssembler.ShotEvidence> collapseShots(List<GenerationTaskResponseDTO> rows) {
        List<GenerationTaskResponseDTO> ordered = new ArrayList<>(rows);
        ordered.sort((a, b) -> {
            if (a.createdAt() == null || b.createdAt() == null) {
                return 0;
            }
            return b.createdAt().compareTo(a.createdAt());
        });
        Map<String, EpisodeEvidenceAssembler.ShotEvidence> collapsed = new LinkedHashMap<>();
        for (GenerationTaskResponseDTO row : ordered) {
            collapsed.computeIfAbsent(row.shotId(), shotId -> new EpisodeEvidenceAssembler.ShotEvidence(
                    shotId, row.status(), firstVideoUri(row), row.attemptCount()));
        }
        return new ArrayList<>(collapsed.values());
    }

    private static String firstVideoUri(GenerationTaskResponseDTO row) {
        if (row.candidates() == null) {
            return null;
        }
        for (GenerationCandidateResponseDTO candidate : row.candidates()) {
            if (candidate.videoUri() != null && !candidate.videoUri().isBlank()) {
                return candidate.videoUri();
            }
        }
        return null;
    }

    private static String strOrNull(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static Integer intOrNull(Object value) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        return null;
    }

    private static Long longOrNull(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        return null;
    }
}
