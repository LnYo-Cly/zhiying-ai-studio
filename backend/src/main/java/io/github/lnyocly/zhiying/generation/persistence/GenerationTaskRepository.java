package io.github.lnyocly.zhiying.generation.persistence;

import io.github.lnyocly.zhiying.generation.domain.GenerationTask;

import java.util.Optional;

public interface GenerationTaskRepository {

    GenerationTask save(GenerationTask task);

    Optional<GenerationTask> findById(String taskId);

    Optional<GenerationTask> findByIdempotency(String projectId, String idempotencyKey);

    void cancel(String taskId);
}
