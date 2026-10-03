package io.github.lnyocly.zhiying.infrastructure.generation.dao.po;

import java.time.Instant;

/** Row shape for {@code generation_task}; JSON columns stay as strings at this layer. */
public class GenerationTaskPO {

    private String taskId;
    private String projectId;
    private String shotId;
    private String idempotencyKey;
    private String requestFingerprint;
    private String reuseFingerprint;
    private String requestPayloadJson;
    private String ownerUserId;
    private String model;
    private String status;
    private int candidateCount;
    private String providerTaskId;
    private String candidatesJson;
    private String errorJson;
    private Instant createdAt;
    private Instant updatedAt;
    private Instant completedAt;
    /** W4c 有界重试:已消费的可重试失败次数。 */
    private int attemptCount;
    /** W4c 有界重试:下一次允许推进的时刻;null 表示立即可推进。 */
    private Instant nextAttemptAt;

    public String getTaskId() { return taskId; }
    public void setTaskId(String taskId) { this.taskId = taskId; }
    public String getProjectId() { return projectId; }
    public void setProjectId(String projectId) { this.projectId = projectId; }
    public String getShotId() { return shotId; }
    public void setShotId(String shotId) { this.shotId = shotId; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
    public String getRequestFingerprint() { return requestFingerprint; }
    public void setRequestFingerprint(String requestFingerprint) { this.requestFingerprint = requestFingerprint; }

    public String getReuseFingerprint() { return reuseFingerprint; }
    public void setReuseFingerprint(String reuseFingerprint) { this.reuseFingerprint = reuseFingerprint; }
    public String getRequestPayloadJson() { return requestPayloadJson; }
    public void setRequestPayloadJson(String requestPayloadJson) { this.requestPayloadJson = requestPayloadJson; }
    public String getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(String ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getCandidateCount() { return candidateCount; }
    public void setCandidateCount(int candidateCount) { this.candidateCount = candidateCount; }
    public String getProviderTaskId() { return providerTaskId; }
    public void setProviderTaskId(String providerTaskId) { this.providerTaskId = providerTaskId; }
    public String getCandidatesJson() { return candidatesJson; }
    public void setCandidatesJson(String candidatesJson) { this.candidatesJson = candidatesJson; }
    public String getErrorJson() { return errorJson; }
    public void setErrorJson(String errorJson) { this.errorJson = errorJson; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public void setCompletedAt(Instant completedAt) { this.completedAt = completedAt; }
    public int getAttemptCount() { return attemptCount; }
    public void setAttemptCount(int attemptCount) { this.attemptCount = attemptCount; }
    public Instant getNextAttemptAt() { return nextAttemptAt; }
    public void setNextAttemptAt(Instant nextAttemptAt) { this.nextAttemptAt = nextAttemptAt; }
}
