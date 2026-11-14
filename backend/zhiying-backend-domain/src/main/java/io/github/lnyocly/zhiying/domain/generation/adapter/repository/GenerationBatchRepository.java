package io.github.lnyocly.zhiying.domain.generation.adapter.repository;

import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;

import java.util.List;

public interface GenerationBatchRepository {

    /** Returns 0 when the wait already owns a batch (unique approval_wait_id). */
    int insertBatch(GenerationBatchEntity batch);

    GenerationBatchEntity findByApprovalWaitId(String approvalWaitId);

    int insertItem(GenerationBatchItemEntity item);

    List<GenerationBatchItemEntity> listItems(String batchId);

    int updateItemTask(String batchId, int itemIndex, String taskId, String effectiveRequestJson,
                       String overridesJson, String status, java.time.Instant updatedAt);
}
