package io.github.lnyocly.zhiying.domain.generation.adapter.repository;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;

import java.util.Optional;
import java.util.List;

public interface GenerationTaskRepository {

    GenerationTask save(GenerationTask task);

    Optional<GenerationTask> findById(String taskId);

    Optional<GenerationTask> findByIdempotency(String projectId, String idempotencyKey);

    /** W4b 产物复用:同 project+user 内复用指纹命中的最近成功任务。 */
    Optional<GenerationTask> findReusable(String projectId, String ownerUserId, String reuseFingerprint);

    List<GenerationTask> findPending(int limit);

    List<GenerationTask> listRecent(int limit);

    void cancel(String taskId);
}
