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

    public Map<String, Object> ensureEpisodeTask(String projectId, int episodeIndex, String title,
                                                 String scopeKey) {
        String taskId = SerialTaskPolicy.episodeTaskId(projectId, episodeIndex);
        TaskRecord existing = gateway.getTask(taskId);
        if (existing != null) {
            return episodeView(existing);
        }
        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put(SerialTaskPolicy.META_EPISODE_STATUS, EpisodeStatus.OPEN.value());
        metadata.put(SerialTaskPolicy.META_EPISODE_INDEX, episodeIndex);
        if (title != null && !title.isBlank()) {
            metadata.put(SerialTaskPolicy.META_EPISODE_TITLE, title.strip());
        }
        metadata.put(SerialTaskPolicy.META_EPISODE_PHASE,
                SerialTaskPolicy.derivePhase(EpisodeStatus.OPEN).value());
        TaskRecord created = gateway.createTask(HarnessTaskSpec.builder()
                .taskId(taskId)
                .scopeKey(scopeKey)
                .title("EP" + episodeIndex + (title != null && !title.isBlank() ? " " + title.strip() : ""))
                .idempotencyKey("episodetask:" + taskId)
                .metadata(metadata)
                .build());
        return episodeView(created);
    }

    public Map<String, Object> getEpisodeTask(String episodeTaskId) {
        TaskRecord task = gateway.getTask(episodeTaskId);
        return task == null ? null : episodeView(task);
    }

    /** One call for tool executors: ensure the task, then apply one event. */
    public Map<String, Object> ensureAndApply(String projectId, int episodeIndex, String title,
                                              String scopeKey, String event, Map<String, Object> patch) {
        ensureEpisodeTask(projectId, episodeIndex, title, scopeKey);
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
        view.put("shotCount", metadata.get(SerialTaskPolicy.META_SHOT_COUNT));
        view.put("verdictNote", metadata.get(SerialTaskPolicy.META_VERDICT_NOTE));
        view.put("harnessStatus", String.valueOf(task.getStatus()));
        view.put("title", task.getTitle());
        view.put("updatedAtEpochMs", task.getUpdatedAtEpochMs());
        return view;
    }
}
