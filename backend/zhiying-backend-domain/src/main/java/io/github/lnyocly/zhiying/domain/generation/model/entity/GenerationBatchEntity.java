package io.github.lnyocly.zhiying.domain.generation.model.entity;

import java.time.Instant;

/** One approved generation batch; {@code approval_wait_id} is its idempotency key. */
public class GenerationBatchEntity {
    private String batchId;
    private String projectId;
    private String workspaceId;
    private String sessionId;
    private String ownerUserId;
    private String approvalWaitId;
    private String status;
    private int itemCount;
    private int selectedCount;
    private int totalCredits;
    private Instant createdAt;
    private Instant updatedAt;

    public String getBatchId() { return batchId; }
    public void setBatchId(String batchId) { this.batchId = batchId; }
    public String getProjectId() { return projectId; }
    public void setProjectId(String projectId) { this.projectId = projectId; }
    public String getWorkspaceId() { return workspaceId; }
    public void setWorkspaceId(String workspaceId) { this.workspaceId = workspaceId; }
    public String getSessionId() { return sessionId; }
    public void setSessionId(String sessionId) { this.sessionId = sessionId; }
    public String getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(String ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getApprovalWaitId() { return approvalWaitId; }
    public void setApprovalWaitId(String approvalWaitId) { this.approvalWaitId = approvalWaitId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getItemCount() { return itemCount; }
    public void setItemCount(int itemCount) { this.itemCount = itemCount; }
    public int getSelectedCount() { return selectedCount; }
    public void setSelectedCount(int selectedCount) { this.selectedCount = selectedCount; }
    public int getTotalCredits() { return totalCredits; }
    public void setTotalCredits(int totalCredits) { this.totalCredits = totalCredits; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
