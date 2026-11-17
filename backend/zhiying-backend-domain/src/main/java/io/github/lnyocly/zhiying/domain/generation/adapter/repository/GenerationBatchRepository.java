package io.github.lnyocly.zhiying.domain.generation.adapter.repository;

import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;

import java.time.Instant;
import java.util.List;

public interface GenerationBatchRepository {

    /** Returns 0 when the wait already owns a batch (unique approval_wait_id). */
    int insertBatch(GenerationBatchEntity batch);

    GenerationBatchEntity findByApprovalWaitId(String approvalWaitId);

    GenerationBatchEntity findById(String batchId);

    /** 会话刷新恢复：该 owner 在该会话最新的一批；没有则 null。 */
    GenerationBatchEntity findLatestBySession(String sessionId, String ownerUserId);

    /** {@code select ... for update}: the batch rollup happens once under this row lock. */
    GenerationBatchEntity lockById(String batchId);

    int insertItem(GenerationBatchItemEntity item);

    List<GenerationBatchItemEntity> listItems(String batchId);

    /** The item whose current attempt is {@code taskId}; null for a non-batch task. */
    GenerationBatchItemEntity findItemByTaskId(String taskId);

    /** CAS close out of queued/running; 0 means another terminal path already closed the batch. */
    int closeBatch(String batchId, String status, Instant updatedAt);

    int updateItemStatus(String batchId, int itemIndex, String status, String errorJson, Instant updatedAt);

    /** Retry: point the item at a fresh task attempt; the previous task row stays for audit. */
    int updateItemRetry(String batchId, int itemIndex, String taskId, String status, Instant updatedAt);

    int updateItemTask(String batchId, int itemIndex, String taskId, String effectiveRequestJson,
                       String overridesJson, String status, Instant updatedAt);

    /** Batches still open for the rollup (queued/running), oldest update first. */
    List<GenerationBatchEntity> listOpen(int limit);
}
