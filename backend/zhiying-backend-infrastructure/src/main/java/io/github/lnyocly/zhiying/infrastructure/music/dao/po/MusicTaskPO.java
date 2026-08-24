package io.github.lnyocly.zhiying.infrastructure.music.dao.po;

import java.time.Instant;

/** Row shape for {@code music_task}. */
public class MusicTaskPO {

    private String taskId;
    private String projectId;
    private String userId;
    private String providerTaskId;
    private String status;
    private String errorCode;
    private String errorMessage;
    private String resultAudioUri;
    private String assetId;
    private Instant createdAt;
    private Instant updatedAt;

    public String getTaskId() { return taskId; }
    public void setTaskId(String taskId) { this.taskId = taskId; }
    public String getProjectId() { return projectId; }
    public void setProjectId(String projectId) { this.projectId = projectId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getProviderTaskId() { return providerTaskId; }
    public void setProviderTaskId(String providerTaskId) { this.providerTaskId = providerTaskId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getErrorCode() { return errorCode; }
    public void setErrorCode(String errorCode) { this.errorCode = errorCode; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public String getResultAudioUri() { return resultAudioUri; }
    public void setResultAudioUri(String resultAudioUri) { this.resultAudioUri = resultAudioUri; }
    public String getAssetId() { return assetId; }
    public void setAssetId(String assetId) { this.assetId = assetId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
