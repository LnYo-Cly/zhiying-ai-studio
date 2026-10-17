package io.github.lnyocly.zhiying.domain.agent.serial;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Episode-task policy: task-id rules, the P0 section 3 state machine, review
 * gate decisions and generation intent-key namespacing. Pure static policy —
 * callers persist through the harness gateway; this class never touches ai4j.
 */
public final class SerialTaskPolicy {

    private SerialTaskPolicy() {
    }

    /** Harness task id for an episode: {@code ep:{projectId}:{episodeIndex}}. */
    public static String episodeTaskId(String projectId, int episodeIndex) {
        if (projectId == null || projectId.isBlank()) {
            throw new IllegalArgumentException("projectId is required");
        }
        if (episodeIndex < 1) {
            throw new IllegalArgumentException("episodeIndex must be >= 1");
        }
        return "ep:" + projectId.strip() + ":" + episodeIndex;
    }

    public record EpisodeRef(String projectId, int episodeIndex) {
    }

    /** Parses {@code ep:{projectId}:{episodeIndex}}; returns null when not an episode task id. */
    public static EpisodeRef parseEpisodeTaskId(String taskId) {
        if (taskId == null || !taskId.startsWith("ep:")) {
            return null;
        }
        int sep = taskId.lastIndexOf(':');
        if (sep <= 3) {
            return null;
        }
        String projectId = taskId.substring(3, sep);
        int episodeIndex;
        try {
            episodeIndex = Integer.parseInt(taskId.substring(sep + 1));
        } catch (NumberFormatException notAnIndex) {
            return null;
        }
        if (projectId.isBlank() || episodeIndex < 1) {
            return null;
        }
        return new EpisodeRef(projectId, episodeIndex);
    }

    // ---- season (serial) task: the requirement's durable home (P3 entry B) ----

    /** Harness task id for a season: {@code serial:{projectId}}; children are episode tasks. */
    public static final String SEASON_TASK_PREFIX = "serial:";

    /** Project id inside a season task id, or null when the id is not a season task. */
    public static String parseSeasonProjectId(String taskId) {
        if (taskId == null || !taskId.startsWith(SEASON_TASK_PREFIX)) {
            return null;
        }
        String projectId = taskId.substring(SEASON_TASK_PREFIX.length()).strip();
        return projectId.isBlank() ? null : projectId;
    }

    /** Harness task id for the season whose plan/requirement the episode tasks belong to. */
    public static String seasonTaskId(String projectId) {
        if (projectId == null || projectId.isBlank()) {
            throw new IllegalArgumentException("projectId is required");
        }
        return SEASON_TASK_PREFIX + projectId.strip();
    }

    /** Metadata key: season project id (season task only). */
    public static final String META_SEASON_PROJECT = "seasonProjectId";
    /** Metadata key: episode count declared by the season plan. */
    public static final String META_SEASON_EPISODE_COUNT = "seasonEpisodeCount";

    // ---- tool-argument vocabulary (declared by the model, enforced by the host) ----

    /** workspace_propose_ops object argument: {@code {index, title?}}. */
    public static final String EPISODE_ARG = "episode";
    /** request_generation passthrough: episode index carried into the approval wait arguments. */
    public static final String EPISODE_INDEX_ARG = "episodeIndex";

    // ---- generation intent-key namespacing ----

    /** Agent intent key for a generation inside an episode: {@code ep{index}:{sessionId}:{waitId}}. */
    public static String episodeIntentKey(int episodeIndex, String sessionId, String waitId) {
        if (episodeIndex < 1 || sessionId == null || sessionId.isBlank()
                || waitId == null || waitId.isBlank()) {
            throw new IllegalArgumentException("episodeIndex/sessionId/waitId are required");
        }
        return "ep" + episodeIndex + ":" + sessionId.strip() + ":" + waitId.strip();
    }

    private static final Pattern EPISODE_SEGMENT = Pattern.compile("ep(\\d+):");

    /**
     * Finds the episode index inside an intent key or full idempotency key
     * ({@code ep3:...}, {@code agent_ep3:...}, {@code replay_agent_ep3:...});
     * null when the key carries no episode segment.
     */
    public static Integer parseEpisodeIndex(String intentOrIdempotencyKey) {
        if (intentOrIdempotencyKey == null) {
            return null;
        }
        Matcher matcher = EPISODE_SEGMENT.matcher(intentOrIdempotencyKey);
        if (!matcher.find()) {
            return null;
        }
        try {
            int index = Integer.parseInt(matcher.group(1));
            return index < 1 ? null : index;
        } catch (NumberFormatException notAnIndex) {
            return null;
        }
    }

    /** DAO needle matching every generation of one episode (originals and replays). */
    public static String episodeIntentNeedle(int episodeIndex) {
        if (episodeIndex < 1) {
            throw new IllegalArgumentException("episodeIndex must be >= 1");
        }
        return "agent_ep" + episodeIndex + ":";
    }

    /**
     * Canonical intent identity: the idempotency key minus every outer
     * {@code agent_}/{@code replay_} prefix. A replay of one intent and the
     * original share the same canonical key, so progress collapses them onto one
     * shot instead of double-counting. Already-canonical keys (the DTO's
     * {@code intentKey} field is pre-stripped once) are returned as-is; null only
     * for a null key.
     */
    public static String canonicalIntentKey(String idempotencyKey) {
        if (idempotencyKey == null) {
            return null;
        }
        String key = idempotencyKey;
        while (true) {
            if (key.startsWith("agent_")) {
                key = key.substring("agent_".length());
            } else if (key.startsWith("replay_")) {
                key = key.substring("replay_".length());
            } else {
                break;
            }
        }
        return key.isBlank() ? null : key;
    }

    // ---- episode state machine (P0 section 3) ----

    public static final String EVENT_PROPOSE_RECEIVED = "propose_received";
    public static final String EVENT_OPS_APPROVED = "ops_approved";
    public static final String EVENT_GEN_STARTED = "gen_started";
    public static final String EVENT_GEN_ALL_TERMINAL = "gen_all_terminal";
    public static final String EVENT_VERDICT_PASS = "verdict_pass";
    public static final String EVENT_VERDICT_FAIL = "verdict_fail";
    public static final String EVENT_CANCEL = "cancel";

    /**
     * Applies one event. Forward transitions are lenient (skipped phases collapse,
     * repeats are idempotent) because rollups race; only the review verdict is a
     * hard gate and throws outside REVIEW.
     */
    public static EpisodeStatus transition(EpisodeStatus from, String event) {
        if (from == null) {
            throw new IllegalArgumentException("current status is required");
        }
        return switch (event) {
            case EVENT_PROPOSE_RECEIVED -> from == EpisodeStatus.OPEN ? EpisodeStatus.PLANNING : from;
            case EVENT_OPS_APPROVED -> (from == EpisodeStatus.OPEN || from == EpisodeStatus.PLANNING)
                    ? EpisodeStatus.QUEUED : from;
            case EVENT_GEN_STARTED -> (from == EpisodeStatus.OPEN || from == EpisodeStatus.PLANNING
                    || from == EpisodeStatus.QUEUED || from == EpisodeStatus.REVIEW)
                    ? EpisodeStatus.RUNNING : from;
            case EVENT_GEN_ALL_TERMINAL -> from == EpisodeStatus.RUNNING ? EpisodeStatus.REVIEW : from;
            case EVENT_VERDICT_PASS -> {
                if (from != EpisodeStatus.REVIEW) {
                    throw new IllegalStateException("verdict pass requires REVIEW, current: " + from.value());
                }
                yield EpisodeStatus.DONE;
            }
            case EVENT_VERDICT_FAIL -> {
                if (from != EpisodeStatus.REVIEW) {
                    throw new IllegalStateException("verdict fail requires REVIEW, current: " + from.value());
                }
                yield EpisodeStatus.PLANNING;
            }
            case EVENT_CANCEL -> from.isTerminal() ? from : EpisodeStatus.CANCELLED;
            default -> throw new IllegalArgumentException("unknown episode event: " + event);
        };
    }

    // ---- harness task mirror (string names; domain must not import ai4j) ----

    public static final String META_EPISODE_STATUS = "episodeStatus";
    public static final String META_EPISODE_INDEX = "episodeIndex";
    public static final String META_EPISODE_TITLE = "episodeTitle";
    public static final String META_SHOT_COUNT = "shotCount";
    public static final String META_EPISODE_PHASE = "episodePhase";
    public static final String META_VERDICT_NOTE = "verdictNote";
    /** One-line story brief of the episode, declared by the season plan (P3 entry B). */
    public static final String META_EPISODE_BRIEF = "episodeBrief";

    /** Brief/plan text limits: long enough for one-paragraph plans, short enough to stay task metadata. */
    public static final int MAX_EPISODE_BRIEF_CHARS = 600;
    public static final int MAX_SEASON_TEXT_CHARS = 4000;

    /** Trims a text argument; blank becomes null so callers can treat absence explicitly. */
    public static String normalizeText(Object raw) {
        if (raw == null) {
            return null;
        }
        String text = String.valueOf(raw).strip();
        return text.isEmpty() ? null : text;
    }


    /** Coarse harness status mirroring the fine episode status. */
    public static String toHarnessStatus(EpisodeStatus status) {
        return switch (status) {
            case OPEN -> "PLANNED";
            case PLANNING, QUEUED, RUNNING -> "ACTIVE";
            case REVIEW -> "IN_REVIEW";
            case DONE -> "DONE";
            case CANCELLED -> "CANCELLED";
        };
    }

    /** Read fine status back from task metadata; defaults to OPEN when absent. */
    public static EpisodeStatus statusFromMetadata(Map<String, Object> metadata) {
        Object raw = metadata == null ? null : metadata.get(META_EPISODE_STATUS);
        EpisodeStatus parsed = raw == null ? null : EpisodeStatus.fromValue(String.valueOf(raw));
        return parsed == null ? EpisodeStatus.OPEN : parsed;
    }

    /**
     * Merges an event application into full task metadata (the gateway replaces
     * metadata wholesale, so callers persist the returned map as-is).
     */
    public static Map<String, Object> metadataAfter(Map<String, Object> current,
                                                    EpisodeStatus next, Map<String, Object> patch) {
        Map<String, Object> merged = new LinkedHashMap<>();
        if (current != null) {
            merged.putAll(current);
        }
        if (patch != null) {
            patch.forEach((key, value) -> {
                if (value == null) {
                    merged.remove(key);
                } else {
                    merged.put(key, value);
                }
            });
        }
        merged.put(META_EPISODE_STATUS, next.value());
        merged.put(META_EPISODE_PHASE, derivePhase(next).value());
        return merged;
    }

    // ---- plan phase (P0 section 4: plan/canvas/media/review) ----

    public enum EpisodePhase {
        PLAN("plan"),
        CANVAS("canvas"),
        MEDIA("media"),
        REVIEW("review");

        private final String value;

        EpisodePhase(String value) {
            this.value = value;
        }

        public String value() {
            return value;
        }
    }

    public static EpisodePhase derivePhase(EpisodeStatus status) {
        return switch (status) {
            case OPEN -> EpisodePhase.PLAN;
            case PLANNING, QUEUED -> EpisodePhase.CANVAS;
            case RUNNING -> EpisodePhase.MEDIA;
            case REVIEW, DONE, CANCELLED -> EpisodePhase.REVIEW;
        };
    }

    // ---- review gate ----

    /**
     * Verdict blockers from current shot counts; empty means the episode may pass.
     * Failed shots must be retried or explicitly rejected back to PLANNING.
     */
    public static List<String> verdictBlockers(long failedShots, long openShots) {
        List<String> blockers = new ArrayList<>();
        if (openShots > 0) {
            blockers.add(openShots + " shots are not terminal yet");
        }
        if (failedShots > 0) {
            blockers.add(failedShots + " shots failed, retry them or reject the episode");
        }
        return blockers;
    }

    // ---- season progression (P2; derived, never persisted) ----

    /**
     * The episode a serial run should work on next: the lowest-index episode that
     * is not DONE/CANCELLED. Null when the season has no open episode (all done or
     * none created). Parallel mode ignores this and may drive several at once.
     */
    public static Integer currentEpisodeIndex(java.util.Map<Integer, EpisodeStatus> byIndex) {
        Integer current = null;
        for (java.util.Map.Entry<Integer, EpisodeStatus> entry : byIndex.entrySet()) {
            if (entry.getKey() == null || entry.getValue() == null || entry.getValue().isTerminal()) {
                continue;
            }
            if (current == null || entry.getKey() < current) {
                current = entry.getKey();
            }
        }
        return current;
    }

    /** {@code episodes} is index→status; returns {episodeCount, doneCount, currentIndex}. */
    public static java.util.Map<String, Object> seasonSummary(java.util.Map<Integer, EpisodeStatus> byIndex) {
        int done = 0;
        for (EpisodeStatus status : byIndex.values()) {
            if (status == EpisodeStatus.DONE) {
                done++;
            }
        }
        java.util.Map<String, Object> summary = new java.util.LinkedHashMap<>();
        summary.put("episodeCount", byIndex.size());
        summary.put("doneCount", done);
        summary.put("currentIndex", currentEpisodeIndex(byIndex));
        return summary;
    }
}
