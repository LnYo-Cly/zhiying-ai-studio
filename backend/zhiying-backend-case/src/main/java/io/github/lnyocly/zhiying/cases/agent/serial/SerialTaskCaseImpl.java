package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.api.agent.dto.EpisodeTaskResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialSeasonResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialTasksResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationCandidateResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SerialTaskPort;
import io.github.lnyocly.zhiying.domain.agent.serial.EpisodeEvidenceAssembler;
import io.github.lnyocly.zhiying.domain.agent.serial.EpisodeStatus;
import io.github.lnyocly.zhiying.domain.agent.serial.SerialTaskPolicy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * Serial/episode orchestration: the season task tree (harness episode tasks)
 * merged with generation rows grouped by episode intent. P2 aggregates from a
 * dedicated per-shot query, includes episodes that have no generations yet, and
 * repairs the crash window between a terminal save and the rollup.
 */
@Service
public class SerialTaskCaseImpl implements ISerialTaskCase, SerialTaskPort {

    private static final Logger log = LoggerFactory.getLogger(SerialTaskCaseImpl.class);

    private static final Set<String> TERMINAL = Set.of("succeeded", "failed", "cancelled");
    private static final int MAX_EPISODES = 60;
    private static final int EPISODE_SHOT_LIMIT = 2000;
    private static final int RECOVER_ROW_LIMIT = 500;

    private final IGenerationTaskCase generationTasks;
    private final AgentRuntimePort runtime;

    public SerialTaskCaseImpl(IGenerationTaskCase generationTasks, AgentRuntimePort runtime) {
        this.generationTasks = generationTasks;
        this.runtime = runtime;
    }

    /** Season snapshot: generation rows and task views keyed by episode index, plus the season task. */
    private record Season(String projectId,
                          Map<String, Object> seasonTask,
                          Map<Integer, List<GenerationTaskResponseDTO>> rowsByIndex,
                          Map<Integer, Map<String, Object>> tasksByIndex,
                          List<Integer> indices) {
    }

    private Season loadSeason(String projectId) {
        String id = requireProject(projectId);
        Map<Integer, List<GenerationTaskResponseDTO>> rowsByIndex = new TreeMap<>();
        for (GenerationTaskResponseDTO row : generationTasks.listEpisodeShots(id, EPISODE_SHOT_LIMIT)) {
            Integer index = SerialTaskPolicy.parseEpisodeIndex(row.intentKey());
            if (index != null) {
                rowsByIndex.computeIfAbsent(index, key -> new ArrayList<>()).add(row);
            }
        }
        Map<Integer, Map<String, Object>> tasksByIndex = new TreeMap<>();
        for (Map<String, Object> view : runtime.listEpisodeTasks(id)) {
            Integer index = intOrNull(view.get("episodeIndex"));
            if (index != null) {
                tasksByIndex.put(index, view);
            }
        }
        TreeSet<Integer> union = new TreeSet<>(rowsByIndex.keySet());
        union.addAll(tasksByIndex.keySet());
        return new Season(id, runtime.getSeasonTask(id), rowsByIndex, tasksByIndex, new ArrayList<>(union));
    }

    @Override
    public SerialTasksResponseDTO listEpisodes(String projectId) {
        Season season = loadSeason(projectId);
        List<EpisodeTaskResponseDTO> episodes = new ArrayList<>();
        for (Integer index : season.indices()) {
            episodes.add(assemble(season.projectId(), index, rowsOf(season, index),
                    season.tasksByIndex().get(index)));
        }
        long done = episodes.stream().filter(episode -> "done".equals(episode.status())).count();
        return new SerialTasksResponseDTO(season.projectId(), seasonDto(season.seasonTask()),
                episodes.size(), (int) done, episodes);
    }

    @Override
    public SerialTasksResponseDTO fanOut(String projectId, Map<String, Object> season, List<Map<String, Object>> episodes,
                                         String scopeKey) {
        String id = requireProject(projectId);
        if (episodes == null || episodes.isEmpty()) {
            throw problem(HttpStatus.BAD_REQUEST, "SERIAL_EPISODES_REQUIRED", "episodes must not be empty");
        }
        if (episodes.size() > MAX_EPISODES) {
            throw problem(HttpStatus.BAD_REQUEST, "SERIAL_EPISODES_TOO_MANY",
                    "at most " + MAX_EPISODES + " episodes per fan-out");
        }
        String effectiveScope = scopeKey == null || scopeKey.isBlank() ? "serial:" + id : scopeKey;
        Map<String, Object> seasonPlan = normalizeSeason(season, episodes.size());
        if (seasonPlan != null) {
            runtime.ensureSeasonTask(id, seasonPlan, effectiveScope);
        }
        Set<Integer> seen = new HashSet<>();
        for (Map<String, Object> episode : episodes) {
            Integer index = intOrNull(episode == null ? null : episode.get("index"));
            if (index == null || index < 1 || index > 999) {
                throw problem(HttpStatus.BAD_REQUEST, "SERIAL_EPISODE_INVALID",
                        "episode index must be an integer from 1 to 999");
            }
            if (!seen.add(index)) {
                throw problem(HttpStatus.BAD_REQUEST, "SERIAL_EPISODE_DUPLICATE",
                        "duplicate episode index in fan-out: " + index);
            }
            String title = SerialTaskPolicy.normalizeText(episode.get("title"));
            String brief = SerialTaskPolicy.normalizeText(episode.get("brief"));
            if (seasonPlan != null && brief == null) {
                throw problem(HttpStatus.BAD_REQUEST, "SERIAL_EPISODE_BRIEF_REQUIRED",
                        "episode " + index + " needs a one-line brief when a season plan is declared");
            }
            if (brief != null && brief.length() > SerialTaskPolicy.MAX_EPISODE_BRIEF_CHARS) {
                throw problem(HttpStatus.BAD_REQUEST, "SERIAL_EPISODE_BRIEF_TOO_LONG",
                        "episode " + index + " brief exceeds " + SerialTaskPolicy.MAX_EPISODE_BRIEF_CHARS
                                + " characters");
            }
            runtime.ensureEpisodeTask(id, index, title, brief, effectiveScope);
        }
        return listEpisodes(id);
    }

    /** Tool-facing variant of {@link #fanOut}: same create, season-progress view. */
    @Override
    public Map<String, Object> fanOutEpisodes(String projectId, Map<String, Object> season,
                                              List<Map<String, Object>> episodes, String scopeKey) {
        fanOut(projectId, season, episodes, scopeKey);
        return seasonProgress(projectId);
    }

    /**
     * Validates the season plan declared by the caller; null when absent (P2-style
     * fan-out without a season task). The requirement is mandatory because it is the
     * only durable copy of the user's one-sentence ask.
     */
    private Map<String, Object> normalizeSeason(Map<String, Object> raw, int episodeCount) {
        if (raw == null || raw.isEmpty()) {
            return null;
        }
        String requirement = SerialTaskPolicy.normalizeText(raw.get("requirement"));
        if (requirement == null) {
            throw problem(HttpStatus.BAD_REQUEST, "SERIAL_SEASON_REQUIREMENT_REQUIRED",
                    "season.requirement (the user's one-sentence ask) is required");
        }
        String plan = SerialTaskPolicy.normalizeText(raw.get("plan"));
        if (plan != null && plan.length() > SerialTaskPolicy.MAX_SEASON_TEXT_CHARS) {
            throw problem(HttpStatus.BAD_REQUEST, "SERIAL_SEASON_PLAN_TOO_LONG",
                    "season.plan exceeds " + SerialTaskPolicy.MAX_SEASON_TEXT_CHARS + " characters");
        }
        Map<String, Object> season = new LinkedHashMap<>();
        season.put("title", SerialTaskPolicy.normalizeText(raw.get("title")));
        season.put("requirement", requirement);
        season.put("plan", plan);
        season.put("episodeCount", episodeCount);
        return season;
    }

    @Override
    public Map<String, Object> seasonProgress(String projectId) {
        SerialTasksResponseDTO season = listEpisodes(projectId);
        List<Map<String, Object>> episodes = new ArrayList<>();
        for (EpisodeTaskResponseDTO episode : season.episodes()) {
            Map<String, Object> view = new LinkedHashMap<>();
            view.put("taskId", episode.taskId());
            view.put("index", episode.episodeIndex());
            view.put("title", episode.episodeTitle());
            view.put("brief", episode.episodeBrief());
            view.put("status", episode.status());
            view.put("phase", episode.phase());
            view.put("progress", episode.progress());
            view.put("verdictNote", episode.verdictNote());
            episodes.add(view);
        }
        Map<Integer, EpisodeStatus> byIndex = new TreeMap<>();
        for (EpisodeTaskResponseDTO episode : season.episodes()) {
            EpisodeStatus status = EpisodeStatus.fromValue(episode.status());
            byIndex.put(episode.episodeIndex(), status == null ? EpisodeStatus.OPEN : status);
        }
        Map<String, Object> out = new LinkedHashMap<>(SerialTaskPolicy.seasonSummary(byIndex));
        out.put("projectId", season.projectId());
        out.put("season", season.season());
        out.put("episodes", episodes);
        return out;
    }

    /**
     * Crash-window repair: a RUNNING episode whose generations are all terminal
     * missed its rollup (process died between the terminal save and the wake);
     * a REVIEW episode that received new work (replay) went back to generating.
     * Idempotent; returns the number of repaired episodes.
     */
    @Override
    public int recover() {
        int repaired = 0;
        for (Map<String, Object> view : runtime.listEpisodeTasks(null)) {
            String taskId = strOrNull(view.get("taskId"));
            SerialTaskPolicy.EpisodeRef ref = SerialTaskPolicy.parseEpisodeTaskId(taskId);
            if (ref == null) {
                continue;
            }
            String status = strOrNull(view.get("status"));
            if (!"running".equals(status) && !"review".equals(status)) {
                continue;
            }
            List<GenerationTaskResponseDTO> rows = generationTasks.listByIntentNeedle(
                    ref.projectId(), SerialTaskPolicy.episodeIntentNeedle(ref.episodeIndex()), RECOVER_ROW_LIMIT);
            if (rows.isEmpty()) {
                continue;
            }
            boolean allTerminal = rows.stream().allMatch(row -> TERMINAL.contains(row.status()));
            try {
                if ("running".equals(status) && allTerminal) {
                    Map<String, Object> updated = runtime.applyEpisodeEvent(
                            taskId, SerialTaskPolicy.EVENT_GEN_ALL_TERMINAL, null);
                    if ("review".equals(updated.get("status"))) {
                        runtime.recordEpisodeEvidence(taskId, "epreview:" + taskId,
                                assembleEvidence(taskId, rows, collapseShots(rows)));
                        repaired++;
                    }
                } else if ("review".equals(status) && !allTerminal) {
                    runtime.applyEpisodeEvent(taskId, SerialTaskPolicy.EVENT_GEN_STARTED, null);
                    repaired++;
                }
            } catch (RuntimeException failure) {
                log.warn("serial recover: cannot repair {}: {}", taskId, failure.toString());
            }
        }
        return repaired;
    }

    @Override
    public EpisodeTaskResponseDTO verdict(String episodeTaskId, boolean approved, String note) {
        SerialTaskPolicy.EpisodeRef ref = SerialTaskPolicy.parseEpisodeTaskId(episodeTaskId);
        if (ref == null) {
            throw problem(HttpStatus.NOT_FOUND, "EPISODE_NOT_FOUND", "not an episode task: " + episodeTaskId);
        }
        Map<String, Object> view = runtime.getEpisodeTask(episodeTaskId);
        if (view == null) {
            throw problem(HttpStatus.NOT_FOUND, "EPISODE_NOT_FOUND",
                    "episode task not found: " + episodeTaskId);
        }
        if (!"review".equals(view.get("status"))) {
            throw problem(HttpStatus.CONFLICT, "EPISODE_NOT_IN_REVIEW",
                    "verdict requires REVIEW, current: " + view.get("status"));
        }
        List<GenerationTaskResponseDTO> rows = generationTasks.listByIntentNeedle(
                ref.projectId(), SerialTaskPolicy.episodeIntentNeedle(ref.episodeIndex()), 500);
        List<EpisodeEvidenceAssembler.ShotEvidence> shots = collapseShots(rows);
        long failed = shots.stream().filter(shot -> "failed".equals(shot.status())).count();
        long open = shots.stream().filter(shot -> !TERMINAL.contains(shot.status())).count();
        if (approved) {
            List<String> blockers = SerialTaskPolicy.verdictBlockers(failed, open);
            if (!blockers.isEmpty()) {
                throw problem(HttpStatus.CONFLICT, "EPISODE_NOT_REVIEWABLE", String.join("; ", blockers));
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
            throw problem(HttpStatus.CONFLICT, "EPISODE_NOT_IN_REVIEW", gate.getMessage());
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

    private List<GenerationTaskResponseDTO> rowsOf(Season season, int index) {
        return season.rowsByIndex().getOrDefault(index, List.of());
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
        String brief = null;
        Integer shotCount = null;
        String verdictNote = null;
        String harnessStatus = null;
        Long updatedAt = null;
        if (view != null) {
            status = String.valueOf(view.getOrDefault("status", "open"));
            phase = String.valueOf(view.getOrDefault("phase", "plan"));
            title = strOrNull(view.get("episodeTitle"));
            brief = strOrNull(view.get("episodeBrief"));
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
                SerialTaskPolicy.episodeTaskId(projectId, episodeIndex), projectId, episodeIndex, title, brief,
                status, phase, shotCount,
                new EpisodeTaskResponseDTO.EpisodeProgressDTO((int) succeeded, (int) failed,
                        (int) open, live.size()),
                verdictNote, harnessStatus, updatedAt, evidence);
    }

    /** Season task view → API DTO; null when the project has no season task yet. */
    private static SerialSeasonResponseDTO seasonDto(Map<String, Object> view) {
        if (view == null) {
            return null;
        }
        return new SerialSeasonResponseDTO(
                strOrNull(view.get("taskId")),
                strOrNull(view.get("projectId")),
                strOrNull(view.get("title")),
                strOrNull(view.get("requirement")),
                strOrNull(view.get("plan")),
                intOrNull(view.get("episodeCount")));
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
     * Collapses generation rows onto one logical shot: newest row wins, and a
     * replay of the same intent collapses onto the original (canonical intent key)
     * instead of double-counting as a second shot.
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
            String canonical = SerialTaskPolicy.canonicalIntentKey(row.intentKey());
            String key = canonical == null ? row.shotId() : canonical;
            collapsed.computeIfAbsent(key, ignored -> new EpisodeEvidenceAssembler.ShotEvidence(
                    row.shotId(), row.status(), firstVideoUri(row), row.attemptCount()));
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

    private static String requireProject(String projectId) {
        if (projectId == null || projectId.isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "SERIAL_PROJECT_REQUIRED", "projectId is required");
        }
        return projectId.strip();
    }

    private static ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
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
