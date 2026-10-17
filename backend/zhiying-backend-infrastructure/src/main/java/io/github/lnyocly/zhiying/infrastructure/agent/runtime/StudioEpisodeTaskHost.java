package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.harness.HarnessActor;
import io.github.lnyocly.ai4j.harness.HarnessCommandGateway;
import io.github.lnyocly.ai4j.harness.HarnessConflictException;
import io.github.lnyocly.ai4j.harness.HarnessEvidenceSpec;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.ai4j.harness.HarnessTaskSpec;
import io.github.lnyocly.ai4j.harness.TaskRecord;
import io.github.lnyocly.ai4j.harness.TaskStatus;
import io.github.lnyocly.zhiying.domain.agent.serial.EpisodeStatus;
import io.github.lnyocly.zhiying.domain.agent.serial.SerialTaskPolicy;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Host-side episode-task persistence behind {@code AgentRuntimePort}. Episode
 * tasks are harness rows driven by host events (never by agent executions);
 * see {@link SerialTaskPolicy} for the state machine.
 */
public class StudioEpisodeTaskHost {

    private final HarnessCommandGateway gateway;
    private final ObjectMapper objectMapper;

    public StudioEpisodeTaskHost(HarnessCommandGateway gateway, ObjectMapper objectMapper) {
        this.gateway = gateway;
        this.objectMapper = objectMapper;
    }

    public Map<String, Object> ensureEpisodeTask(String projectId, int episodeIndex, String title, String brief,
                                                 String scopeKey) {
        String taskId = SerialTaskPolicy.episodeTaskId(projectId, episodeIndex);
        TaskRecord existing = gateway.getTask(taskId);
        if (existing != null) {
            return refreshEpisode(existing, title, brief);
        }
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put(SerialTaskPolicy.META_EPISODE_STATUS, EpisodeStatus.OPEN.value());
        metadata.put(SerialTaskPolicy.META_EPISODE_INDEX, episodeIndex);
        applyEpisodeText(metadata, title, brief);
        metadata.put(SerialTaskPolicy.META_EPISODE_PHASE,
                SerialTaskPolicy.derivePhase(EpisodeStatus.OPEN).value());
        String seasonTaskId = SerialTaskPolicy.seasonTaskId(projectId);
        TaskRecord created = gateway.createTask(HarnessTaskSpec.builder()
                .taskId(taskId)
                .scopeKey(scopeKey)
                .parentTaskId(gateway.getTask(seasonTaskId) == null ? null : seasonTaskId)
                .title(episodeTitle(episodeIndex, title))
                .goal(SerialTaskPolicy.normalizeText(brief))
                .idempotencyKey("episodetask:" + taskId)
                .metadata(metadata)
                .build());
        return episodeView(created);
    }

    /** Re-declaring an episode keeps its state; only supplied title/brief refresh the task text. */
    private Map<String, Object> refreshEpisode(TaskRecord existing, String title, String brief) {
        String nextTitle = SerialTaskPolicy.normalizeText(title);
        String nextBrief = SerialTaskPolicy.normalizeText(brief);
        Map<String, Object> metadata = existing.getMetadata() == null
                ? new LinkedHashMap<>() : new LinkedHashMap<>(existing.getMetadata());
        boolean titleChanged = nextTitle != null
                && !nextTitle.equals(SerialTaskPolicy.normalizeText(metadata.get(SerialTaskPolicy.META_EPISODE_TITLE)));
        boolean briefChanged = nextBrief != null
                && !nextBrief.equals(SerialTaskPolicy.normalizeText(metadata.get(SerialTaskPolicy.META_EPISODE_BRIEF)));
        if (!titleChanged && !briefChanged) {
            return episodeView(existing);
        }
        applyEpisodeText(metadata, titleChanged ? nextTitle : null, briefChanged ? nextBrief : null);
        Integer index = intOrNull(metadata.get(SerialTaskPolicy.META_EPISODE_INDEX));
        TaskRecord updated = gateway.updateTask(existing.getTaskId(),
                titleChanged ? episodeTitle(index == null ? 0 : index, nextTitle) : null,
                briefChanged ? nextBrief : null, null, metadata);
        return episodeView(updated);
    }

    private static void applyEpisodeText(Map<String, Object> metadata, String title, String brief) {
        String nextTitle = SerialTaskPolicy.normalizeText(title);
        if (nextTitle != null) {
            metadata.put(SerialTaskPolicy.META_EPISODE_TITLE, nextTitle);
        }
        String nextBrief = SerialTaskPolicy.normalizeText(brief);
        if (nextBrief != null) {
            metadata.put(SerialTaskPolicy.META_EPISODE_BRIEF, nextBrief);
        }
    }

    private static String episodeTitle(int episodeIndex, String title) {
        String text = SerialTaskPolicy.normalizeText(title);
        return "EP" + episodeIndex + (text == null ? "" : " " + text);
    }

    public Map<String, Object> getEpisodeTask(String episodeTaskId) {
        TaskRecord task = gateway.getTask(episodeTaskId);
        return task == null ? null : episodeView(task);
    }

    /**
     * Idempotent ensure of the season task: goal carries the original requirement,
     * plan carries the season plan, children are the episode tasks. Re-declaring
     * refreshes only the supplied fields (title/requirement/plan) and never touches
     * the episode tree.
     */
    public Map<String, Object> ensureSeasonTask(String projectId, Map<String, Object> season, String scopeKey) {
        String taskId = SerialTaskPolicy.seasonTaskId(projectId);
        TaskRecord existing = gateway.getTask(taskId);
        String title = SerialTaskPolicy.normalizeText(season == null ? null : season.get("title"));
        String requirement = SerialTaskPolicy.normalizeText(season == null ? null : season.get("requirement"));
        String plan = SerialTaskPolicy.normalizeText(season == null ? null : season.get("plan"));
        Object rawCount = season == null ? null : season.get("episodeCount");
        Integer episodeCount = intOrNull(rawCount);
        if (existing != null) {
            boolean titleChanged = title != null && !title.equals(existing.getTitle());
            boolean requirementChanged = requirement != null && !requirement.equals(existing.getGoal());
            boolean planChanged = plan != null && !plan.equals(existing.getPlan());
            Object oldCount = existing.getMetadata() == null
                    ? null : existing.getMetadata().get(SerialTaskPolicy.META_SEASON_EPISODE_COUNT);
            boolean countChanged = episodeCount != null && !episodeCount.equals(intOrNull(oldCount));
            if (!titleChanged && !requirementChanged && !planChanged && !countChanged) {
                return seasonView(existing);
            }
            Map<String, Object> metadata = new LinkedHashMap<>();
            if (existing.getMetadata() != null) {
                metadata.putAll(existing.getMetadata());
            }
            metadata.put(SerialTaskPolicy.META_SEASON_PROJECT, projectId.strip());
            if (episodeCount != null) {
                metadata.put(SerialTaskPolicy.META_SEASON_EPISODE_COUNT, episodeCount);
            }
            return seasonView(gateway.updateTask(taskId,
                    titleChanged ? title : null,
                    requirementChanged ? requirement : null,
                    planChanged ? plan : null,
                    metadata));
        }
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put(SerialTaskPolicy.META_SEASON_PROJECT, projectId.strip());
        if (episodeCount != null) {
            metadata.put(SerialTaskPolicy.META_SEASON_EPISODE_COUNT, episodeCount);
        }
        TaskRecord created = gateway.createTask(HarnessTaskSpec.builder()
                .taskId(taskId)
                .scopeKey(scopeKey)
                .title(title == null ? "SEASON " + projectId.strip() : title)
                .goal(requirement)
                .plan(plan)
                .idempotencyKey("seasontask:" + taskId)
                .metadata(metadata)
                .build());
        return seasonView(created);
    }

    /** Current season task view, or null when the project has no season task. */
    public Map<String, Object> getSeasonTask(String projectId) {
        TaskRecord task = gateway.getTask(SerialTaskPolicy.seasonTaskId(projectId));
        return task == null ? null : seasonView(task);
    }

    /** Durable evidence rows for the admin audit surface, newest first. */
    public List<Map<String, Object>> listEvidence(int limit) {
        List<Map<String, Object>> views = new ArrayList<>();
        for (io.github.lnyocly.ai4j.harness.EvidenceRecord evidence :
                gateway.listEvidenceInScope(null)) {
            if (evidence == null) {
                continue;
            }
            Map<String, Object> view = new LinkedHashMap<>();
            view.put("evidenceId", evidence.getEvidenceId());
            view.put("taskId", evidence.getTaskId());
            view.put("executionId", evidence.getExecutionId());
            view.put("kind", evidence.getKind());
            view.put("summary", evidence.getSummary());
            var provenance = evidence.getProvenance();
            var actor = provenance == null ? null : provenance.getActor();
            view.put("actorKind", actor == null ? null : actor.getKind());
            view.put("actorId", actor == null ? null : actor.getId());
            view.put("createdAtEpochMs", evidence.getCreatedAtEpochMs());
            views.add(view);
        }
        views.sort((a, b) -> Long.compare(
                (Long) b.getOrDefault("createdAtEpochMs", 0L),
                (Long) a.getOrDefault("createdAtEpochMs", 0L)));
        return limit > 0 && views.size() > limit ? new ArrayList<>(views.subList(0, limit)) : views;
    }

    /** One call for tool executors: ensure the task, then apply one event. */
    public Map<String, Object> ensureAndApply(String projectId, int episodeIndex, String title,
                                              String scopeKey, String event, Map<String, Object> patch) {
        ensureEpisodeTask(projectId, episodeIndex, title, null, scopeKey);
        return applyEpisodeEvent(SerialTaskPolicy.episodeTaskId(projectId, episodeIndex), event, patch);
    }

    /**
     * Episode views of one project ordered by index; {@code projectId} null/blank
     * means every episode task (season recovery sweep).
     */
    public List<Map<String, Object>> listEpisodeTasks(String projectId) {
        String prefix = projectId == null || projectId.isBlank()
                ? "ep:" : "ep:" + projectId.strip() + ":";
        List<Map<String, Object>> views = new ArrayList<>();
        for (TaskRecord task : gateway.listTasks()) {
            if (task == null || task.getTaskId() == null || !task.getTaskId().startsWith(prefix)) {
                continue;
            }
            if (SerialTaskPolicy.parseEpisodeTaskId(task.getTaskId()) == null) {
                continue;
            }
            views.add(episodeView(task));
        }
        views.sort((a, b) -> {
            Integer left = intOrNull(a.get("episodeIndex"));
            Integer right = intOrNull(b.get("episodeIndex"));
            return Integer.compare(left == null ? 0 : left, right == null ? 0 : right);
        });
        return views;
    }

    public record EpisodeDecl(int index, String title) {
    }

    /** Parses the propose_ops episode argument; null when absent or malformed (caller reports). */
    public static EpisodeDecl proposeDecl(Map<String, Object> args) {
        Object raw = args.get(SerialTaskPolicy.EPISODE_ARG);
        if (!(raw instanceof Map<?, ?> map)) {
            return null;
        }
        Integer index = intOrNull(map.get("index"));
        if (index == null || index < 1) {
            return null;
        }
        Object title = map.get("title");
        return new EpisodeDecl(index, title == null ? null : String.valueOf(title));
    }

    public static Integer intOrNull(Object value) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        if (value instanceof String text && !text.isBlank()) {
            try {
                return Integer.parseInt(text.strip());
            } catch (NumberFormatException notAnInt) {
                return null;
            }
        }
        return null;
    }

    /**
     * Tool-executor entry: persists the event only under a harness-governed
     * execution (outside it — unit tests — there is no gateway; the stamp
     * still carries the deterministic task id).
     */
    public static void applyFromDeclOrSkip(HarnessExecutionContext harness, ObjectMapper objectMapper,
                                           String workspaceId, EpisodeDecl episode, String event,
                                           Map<String, Object> patch) {
        if (harness == null) {
            return;
        }
        new StudioEpisodeTaskHost(harness.getGateway(), objectMapper).ensureAndApply(
                workspaceId, episode.index(), episode.title(), harness.getScopeKey(), event, patch);
    }

    public static int countAddNodes(List<?> ops) {
        int count = 0;
        for (Object op : ops) {
            if (op instanceof Map<?, ?> map && "add-node".equals(String.valueOf(map.get("kind")))) {
                count++;
            }
        }
        return count;
    }

    public Map<String, Object> applyEpisodeEvent(String episodeTaskId, String event,
                                                 Map<String, Object> patch) {
        TaskRecord task = gateway.getTask(episodeTaskId);
        if (task == null) {
            throw new IllegalStateException("episode task not found: " + episodeTaskId);
        }
        EpisodeStatus next = SerialTaskPolicy.transition(
                SerialTaskPolicy.statusFromMetadata(task.getMetadata()), event);
        Map<String, Object> metadata = SerialTaskPolicy.metadataAfter(task.getMetadata(), next, patch);
        Object title = patch == null ? null : patch.get(SerialTaskPolicy.META_EPISODE_TITLE);
        gateway.updateTask(episodeTaskId, title == null ? null : String.valueOf(title), null, null, metadata);
        mirrorHarnessStatus(episodeTaskId, task.getStatus(), next, event);
        return episodeView(gateway.getTask(episodeTaskId));
    }

    /**
     * Mirrors the fine episode status onto the coarse harness status. Episode
     * DONE intentionally stays IN_REVIEW: harness DONE requires the submission
     * flow (execution-bound submission + acceptance), which P1 verdicts bypass
     * by design; the fine status in metadata is authoritative.
     */
    private void mirrorHarnessStatus(String episodeTaskId, TaskStatus current, EpisodeStatus next,
                                     String event) {
        String target = SerialTaskPolicy.toHarnessStatus(next);
        if ("DONE".equals(target) || target.equals(String.valueOf(current))) {
            return;
        }
        // Host-driven: a system actor, because an agent actor may not enter review directly.
        gateway.transitionTask(episodeTaskId, TaskStatus.valueOf(target),
                "episode event: " + event, HarnessActor.system(StudioHarnessSliceSupport.HARNESS_ID));
    }

    public void recordEpisodeEvidence(String episodeTaskId, String evidenceId,
                                      Map<String, Object> evidence) {
        TaskRecord task = gateway.getTask(episodeTaskId);
        if (task == null) {
            throw new IllegalStateException("episode task not found: " + episodeTaskId);
        }
        String summary;
        try {
            summary = objectMapper.writeValueAsString(evidence);
        } catch (Exception exception) {
            throw new IllegalStateException("episode evidence is not serializable", exception);
        }
        try {
            gateway.recordEvidence(HarnessEvidenceSpec.builder()
                    .evidenceId(evidenceId)
                    .scopeKey(task.getScopeKey())
                    .taskId(episodeTaskId)
                    .kind("episode_review")
                    .summary(summary)
                    .build());
        } catch (HarnessConflictException alreadyRecorded) {
            // Idempotent retry: concurrent rollups (or a re-review after a
            // regress) record under the same purpose id; the first write wins
            // and the verdict always assembles fresh evidence anyway.
        }
    }

    private static Map<String, Object> episodeView(TaskRecord task) {
        Map<String, Object> metadata = task.getMetadata() == null ? Map.of() : task.getMetadata();
        EpisodeStatus status = SerialTaskPolicy.statusFromMetadata(metadata);
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("taskId", task.getTaskId());
        view.put("status", status.value());
        view.put("phase", SerialTaskPolicy.derivePhase(status).value());
        view.put("episodeIndex", metadata.get(SerialTaskPolicy.META_EPISODE_INDEX));
        view.put("episodeTitle", metadata.get(SerialTaskPolicy.META_EPISODE_TITLE));
        view.put("episodeBrief", metadata.get(SerialTaskPolicy.META_EPISODE_BRIEF));
        view.put("shotCount", metadata.get(SerialTaskPolicy.META_SHOT_COUNT));
        view.put("verdictNote", metadata.get(SerialTaskPolicy.META_VERDICT_NOTE));
        view.put("harnessStatus", String.valueOf(task.getStatus()));
        view.put("title", task.getTitle());
        view.put("updatedAtEpochMs", task.getUpdatedAtEpochMs());
        return view;
    }

    private static Map<String, Object> seasonView(TaskRecord task) {
        Map<String, Object> metadata = task.getMetadata() == null ? Map.of() : task.getMetadata();
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("taskId", task.getTaskId());
        view.put("projectId", metadata.get(SerialTaskPolicy.META_SEASON_PROJECT));
        view.put("title", task.getTitle());
        view.put("requirement", task.getGoal());
        view.put("plan", task.getPlan());
        view.put("episodeCount", metadata.get(SerialTaskPolicy.META_SEASON_EPISODE_COUNT));
        view.put("updatedAtEpochMs", task.getUpdatedAtEpochMs());
        return view;
    }
}
