package io.github.lnyocly.zhiying.generation.persistence;

import io.github.lnyocly.zhiying.generation.domain.GenerationTask;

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
        tasks.put(task.taskId(), task);
        idempotencyIndex.put(new IdempotencyKey(task.projectId(), task.idempotencyKey()), task.taskId());
        return task;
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

    private record IdempotencyKey(String projectId, String idempotencyKey) {
    }
}
