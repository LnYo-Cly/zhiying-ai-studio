package io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository;

import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationBatchRepository;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import io.github.lnyocly.zhiying.infrastructure.generation.dao.IGenerationBatchDao;
import io.github.lnyocly.zhiying.infrastructure.generation.dao.po.GenerationBatchItemPO;
import io.github.lnyocly.zhiying.infrastructure.generation.dao.po.GenerationBatchPO;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
public class GenerationBatchRepositoryAdapter implements GenerationBatchRepository {

    private final IGenerationBatchDao dao;

    public GenerationBatchRepositoryAdapter(IGenerationBatchDao dao) {
        this.dao = dao;
    }

    @Override
    public int insertBatch(GenerationBatchEntity batch) {
        return dao.insertBatch(toPO(batch));
    }

    @Override
    public GenerationBatchEntity findByApprovalWaitId(String approvalWaitId) {
        GenerationBatchPO row = dao.findByApprovalWaitId(approvalWaitId);
        return row == null ? null : toEntity(row);
    }

    @Override
    public GenerationBatchEntity findById(String batchId) {
        GenerationBatchPO row = dao.findById(batchId);
        return row == null ? null : toEntity(row);
    }

    @Override
    public GenerationBatchEntity findLatestBySession(String sessionId, String ownerUserId) {
        GenerationBatchPO row = dao.findLatestBySession(sessionId, ownerUserId);
        return row == null ? null : toEntity(row);
    }

    @Override
    public GenerationBatchEntity lockById(String batchId) {
        GenerationBatchPO row = dao.lockById(batchId);
        return row == null ? null : toEntity(row);
    }

    @Override
    public int insertItem(GenerationBatchItemEntity item) {
        return dao.insertItem(toPO(item));
    }

    @Override
    public List<GenerationBatchItemEntity> listItems(String batchId) {
        return dao.listItems(batchId).stream().map(GenerationBatchRepositoryAdapter::toItemEntity).toList();
    }

    @Override
    public GenerationBatchItemEntity findItemByTaskId(String taskId) {
        GenerationBatchItemPO row = dao.findItemByTaskId(taskId);
        return row == null ? null : toItemEntity(row);
    }

    @Override
    public int closeBatch(String batchId, String status, Instant updatedAt) {
        return dao.closeBatch(batchId, status, updatedAt);
    }

    @Override
    public int updateItemStatus(String batchId, int itemIndex, String status, String errorJson, Instant updatedAt) {
        return dao.updateItemStatus(batchId, itemIndex, status, errorJson, updatedAt);
    }

    @Override
    public int updateItemRetry(String batchId, int itemIndex, String taskId, String status, Instant updatedAt) {
        return dao.updateItemRetry(batchId, itemIndex, taskId, status, updatedAt);
    }

    @Override
    public int updateItemTask(String batchId, int itemIndex, String taskId, String effectiveRequestJson,
                              String overridesJson, String status, Instant updatedAt) {
        return dao.updateItemTask(batchId, itemIndex, taskId, effectiveRequestJson,
                overridesJson, status, updatedAt);
    }

    @Override
    public List<GenerationBatchEntity> listOpen(int limit) {
        return dao.listOpen(limit).stream().map(GenerationBatchRepositoryAdapter::toEntity).toList();
    }

    private static GenerationBatchPO toPO(GenerationBatchEntity entity) {
        GenerationBatchPO po = new GenerationBatchPO();
        po.setBatchId(entity.getBatchId());
        po.setProjectId(entity.getProjectId());
        po.setWorkspaceId(entity.getWorkspaceId());
        po.setSessionId(entity.getSessionId());
        po.setOwnerUserId(entity.getOwnerUserId());
        po.setApprovalWaitId(entity.getApprovalWaitId());
        po.setStatus(entity.getStatus());
        po.setItemCount(entity.getItemCount());
        po.setSelectedCount(entity.getSelectedCount());
        po.setTotalCredits(entity.getTotalCredits());
        po.setCreatedAt(entity.getCreatedAt());
        po.setUpdatedAt(entity.getUpdatedAt());
        return po;
    }

    private static GenerationBatchEntity toEntity(GenerationBatchPO po) {
        GenerationBatchEntity entity = new GenerationBatchEntity();
        entity.setBatchId(po.getBatchId());
        entity.setProjectId(po.getProjectId());
        entity.setWorkspaceId(po.getWorkspaceId());
        entity.setSessionId(po.getSessionId());
        entity.setOwnerUserId(po.getOwnerUserId());
        entity.setApprovalWaitId(po.getApprovalWaitId());
        entity.setStatus(po.getStatus());
        entity.setItemCount(po.getItemCount());
        entity.setSelectedCount(po.getSelectedCount());
        entity.setTotalCredits(po.getTotalCredits());
        entity.setCreatedAt(po.getCreatedAt());
        entity.setUpdatedAt(po.getUpdatedAt());
        return entity;
    }

    private static GenerationBatchItemPO toPO(GenerationBatchItemEntity entity) {
        GenerationBatchItemPO po = new GenerationBatchItemPO();
        po.setBatchId(entity.getBatchId());
        po.setItemIndex(entity.getItemIndex());
        po.setOriginalRequestJson(entity.getOriginalRequestJson());
        po.setEffectiveRequestJson(entity.getEffectiveRequestJson());
        po.setOverridesJson(entity.getOverridesJson());
        po.setSelected(entity.isSelected());
        po.setReused(entity.isReused());
        po.setStatus(entity.getStatus());
        po.setCurrentTaskId(entity.getCurrentTaskId());
        po.setErrorJson(entity.getErrorJson());
        po.setCreatedAt(entity.getCreatedAt());
        po.setUpdatedAt(entity.getUpdatedAt());
        return po;
    }

    private static GenerationBatchItemEntity toItemEntity(GenerationBatchItemPO po) {
        GenerationBatchItemEntity entity = new GenerationBatchItemEntity();
        entity.setBatchId(po.getBatchId());
        entity.setItemIndex(po.getItemIndex());
        entity.setOriginalRequestJson(po.getOriginalRequestJson());
        entity.setEffectiveRequestJson(po.getEffectiveRequestJson());
        entity.setOverridesJson(po.getOverridesJson());
        entity.setSelected(po.isSelected());
        entity.setReused(po.isReused());
        entity.setStatus(po.getStatus());
        entity.setCurrentTaskId(po.getCurrentTaskId());
        entity.setErrorJson(po.getErrorJson());
        entity.setCreatedAt(po.getCreatedAt());
        entity.setUpdatedAt(po.getUpdatedAt());
        return entity;
    }
}
