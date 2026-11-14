package io.github.lnyocly.zhiying.domain.generation.model.entity;

import java.time.Instant;

/** A logical item in a batch; {@code currentTaskId} points at the latest execution attempt. */
public class GenerationBatchItemEntity {
    private String batchId;
    private int itemIndex;
    private String originalRequestJson;
    private String effectiveRequestJson;
    private String overridesJson;
    private boolean selected;
    /** True when the approved item hit the W4b reuse cache: no worker ever runs it. */
    private boolean reused;
    private String status;
    private String currentTaskId;
    private String errorJson;
    private Instant createdAt;
    private Instant updatedAt;

    public String getBatchId() { return batchId; }
    public void setBatchId(String batchId) { this.batchId = batchId; }
    public int getItemIndex() { return itemIndex; }
    public void setItemIndex(int itemIndex) { this.itemIndex = itemIndex; }
    public String getOriginalRequestJson() { return originalRequestJson; }
    public void setOriginalRequestJson(String originalRequestJson) { this.originalRequestJson = originalRequestJson; }
    public String getEffectiveRequestJson() { return effectiveRequestJson; }
    public void setEffectiveRequestJson(String effectiveRequestJson) { this.effectiveRequestJson = effectiveRequestJson; }
    public String getOverridesJson() { return overridesJson; }
    public void setOverridesJson(String overridesJson) { this.overridesJson = overridesJson; }
    public boolean isSelected() { return selected; }
    public void setSelected(boolean selected) { this.selected = selected; }
    public boolean isReused() { return reused; }
    public void setReused(boolean reused) { this.reused = reused; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getCurrentTaskId() { return currentTaskId; }
    public void setCurrentTaskId(String currentTaskId) { this.currentTaskId = currentTaskId; }
    public String getErrorJson() { return errorJson; }
    public void setErrorJson(String errorJson) { this.errorJson = errorJson; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
