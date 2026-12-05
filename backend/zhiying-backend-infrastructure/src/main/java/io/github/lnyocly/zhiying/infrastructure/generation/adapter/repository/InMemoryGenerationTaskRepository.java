package io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository;

import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;

import java.time.Instant;
import java.util.List;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Test double. Production runs on {@link JdbcGenerationTaskRepository}; this one is no longer
 * a Spring bean, because an in-memory store cannot roll back with the caller's transaction.
 */
public class InMemoryGenerationTaskRepository implements GenerationTaskRepository {

    private final Map<String, GenerationTask> tasks = new ConcurrentHashMap<>();
    private final Map<IdempotencyKey, String> idempotencyIndex = new ConcurrentHashMap<>();

    @Override
    public GenerationTask save(GenerationTask task) {
        // 终态吸收：已落 terminal 的行不被迟到的 worker 写覆——cancel/完成竞态下首个终态胜出。
        tasks.compute(task.taskId(), (id, existing) ->
                existing != null && existing.status().isTerminal() ? existing : task);
        idempotencyIndex.put(new IdempotencyKey(task.projectId(), task.idempotencyKey()), task.taskId());
        return tasks.get(task.taskId());
    }

    @Override
    public boolean insertIfAbsent(GenerationTask task) {
        // 先放 tasks 再原子占 idempotencyIndex：胜出线程对其他线程立即可见，落败线程清理临时 taskId。
        tasks.put(task.taskId(), task);
        IdempotencyKey key = new IdempotencyKey(task.projectId(), task.idempotencyKey());
        String existingTaskId = idempotencyIndex.putIfAbsent(key, task.taskId());
        if (existingTaskId != null && !existingTaskId.equals(task.taskId())) {
            tasks.remove(task.taskId());
            return false;
        }
        return true;
    }

    @Override
    public Optional<GenerationTask> findById(String taskId) {
        return Optional.ofNullable(tasks.get(taskId));
    }

    @Override
    public Optional<GenerationTask> findByIdempotency(String projectId, String idempotencyKey) {
        String taskId = idempotencyIndex.get(new IdempotencyKey(projectId, idempotencyKey));
        return taskId == null ? Optional.empty() : findById(taskId);
    }

    @Override
    public Optional<GenerationTask> findReusable(String projectId, String ownerUserId, String reuseFingerprint) {
        if (ownerUserId == null || reuseFingerprint == null) {
            return Optional.empty();
        }
        return tasks.values().stream()
                .filter(task -> task.status() == GenerationTaskStatus.SUCCEEDED
                        && projectId.equals(task.projectId())
                        && ownerUserId.equals(task.ownerUserId())
                        && reuseFingerprint.equals(task.reuseFingerprint()))
                .max(java.util.Comparator.comparing(GenerationTask::createdAt).thenComparing(GenerationTask::taskId));
    }

    @Override
    public List<GenerationTask> findPending(int limit) {
        return tasks.values().stream()
                .filter(task -> task.status() == GenerationTaskStatus.QUEUED
                        || task.status() == GenerationTaskStatus.SUBMITTED
                        || task.status() == GenerationTaskStatus.RUNNING)
                .limit(limit)
                .toList();
    }

    @Override
    public List<GenerationTask> listRetryExhausted(int limit) {
        return tasks.values().stream()
                .filter(task -> task.status() == GenerationTaskStatus.FAILED
                        && task.error() != null
                        && "generation_retry_exhausted".equals(task.error().code()))
                .sorted((a, b) -> b.updatedAt().compareTo(a.updatedAt()))
                .limit(limit)
                .toList();
    }

    @Override
    public List<GenerationTask> listRecent(int limit) {
        return tasks.values().stream()
                .sorted((a, b) -> b.createdAt().compareTo(a.createdAt()))
                .limit(limit)
                .toList();
    }

    /** 项目动态（C2）：与 JDBC 同序——完成/更新时间倒序。 */
    @Override
    public List<GenerationTask> listByProject(String projectId, int limit) {
        return tasks.values().stream()
                .filter(task -> projectId.equals(task.projectId()))
                .sorted((a, b) -> activityAt(b).compareTo(activityAt(a)))
                .limit(Math.max(0, limit))
                .toList();
    }

    private static Instant activityAt(GenerationTask task) {
        if (task.completedAt() != null) return task.completedAt();
        if (task.updatedAt() != null) return task.updatedAt();
        return task.createdAt();
    }

    @Override
    public List<GenerationTask> listAdmin(int offset, int limit, String projectId, String status, String origin) {
        return tasks.values().stream()
                .filter(task -> projectId == null || projectId.isBlank() || projectId.equals(task.projectId()))
                .filter(task -> matchStatus(task, status))
                .filter(task -> matchOrigin(task, origin))
                .sorted((a, b) -> b.createdAt().compareTo(a.createdAt()))
                .skip(Math.max(0, offset))
                .limit(Math.max(0, limit))
                .toList();
    }

    @Override
    public long countAdmin(String projectId, String status, String origin) {
        return tasks.values().stream()
                .filter(task -> projectId == null || projectId.isBlank() || projectId.equals(task.projectId()))
                .filter(task -> matchStatus(task, status))
                .filter(task -> matchOrigin(task, origin))
                .count();
    }

    private static boolean matchStatus(GenerationTask task, String status) {
        if (status == null || status.isBlank()) {
            return true;
        }
        if ("active".equals(status)) {
            return !task.status().isTerminal();
        }
        return status.equals(task.status().value());
    }

    private static boolean matchOrigin(GenerationTask task, String origin) {
        if (origin == null || origin.isBlank()) {
            return true;
        }
        String key = task.idempotencyKey() == null ? "" : task.idempotencyKey();
        return switch (origin) {
            case "agent" -> key.startsWith("agent_");
            case "replay" -> key.startsWith("replay_");
            case "api" -> !key.startsWith("agent_") && !key.startsWith("replay_");
            default -> true;
        };
    }

    @Override
    public List<GenerationTask> listByIntentNeedle(String projectId, String needle, int limit) {
        return tasks.values().stream()
                .filter(task -> projectId.equals(task.projectId())
                        && task.idempotencyKey() != null && task.idempotencyKey().contains(needle))
                .sorted((a, b) -> a.createdAt().compareTo(b.createdAt()))
                .limit(Math.max(0, limit))
                .toList();
    }

    /** 与 JDBC 同语义：按剥离前缀后的逻辑意图取最新一行（重放归一到原始意图）。 */
    @Override
    public List<GenerationTask> listEpisodeShots(String projectId, int limit) {
        java.util.Map<String, GenerationTask> latest = new java.util.LinkedHashMap<>();
        for (GenerationTask task : tasks.values()) {
            if (!projectId.equals(task.projectId()) || task.idempotencyKey() == null
                    || !task.idempotencyKey().contains("agent_ep")) {
                continue;
            }
            String canonical = canonicalKey(task.idempotencyKey());
            GenerationTask current = latest.get(canonical);
            if (current == null || task.createdAt().isAfter(current.createdAt())) {
                latest.put(canonical, task);
            }
        }
        return latest.values().stream().limit(Math.max(0, limit)).toList();
    }

    private static String canonicalKey(String key) {
        String out = key;
        while (out.startsWith("agent_") || out.startsWith("replay_")) {
            out = out.startsWith("agent_") ? out.substring("agent_".length()) : out.substring("replay_".length());
        }
        return out;
    }

    private record IdempotencyKey(String projectId, String idempotencyKey) {
    }

    @Override
    public void cancel(String taskId) {
        // 与 JDBC 版同一守卫：终态行不可被取消覆写（首个终态胜出）。
        tasks.computeIfPresent(taskId, (id, task) -> task.status().isTerminal() ? task : new GenerationTask(
                task.taskId(), task.projectId(), task.shotId(), task.model(),
                task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(), task.reuseFingerprint(),
                task.requestPayloadJson(), task.ownerUserId(),
                GenerationTaskStatus.CANCELLED, task.providerTaskId(), task.candidates(),
                task.error(), task.createdAt(), Instant.now(), Instant.now(),
                task.attemptCount(), task.nextAttemptAt()
        ));
    }
}
