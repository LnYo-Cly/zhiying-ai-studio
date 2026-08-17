package io.github.lnyocly.zhiying.domain.generation.adapter.repository;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;

import java.util.Optional;
import java.util.List;

public interface GenerationTaskRepository {

    GenerationTask save(GenerationTask task);

    Optional<GenerationTask> findById(String taskId);

    Optional<GenerationTask> findByIdempotency(String projectId, String idempotencyKey);

    List<GenerationTask> findPending(int limit);

    List<GenerationTask> listRecent(int limit);

    void cancel(String taskId);
}
