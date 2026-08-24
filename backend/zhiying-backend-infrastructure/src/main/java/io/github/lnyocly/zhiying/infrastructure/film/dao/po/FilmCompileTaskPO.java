package io.github.lnyocly.zhiying.infrastructure.film.dao.po;

import java.time.Instant;

/** Row shape for {@code film_compile_task}. */
public class FilmCompileTaskPO {

    private String taskId;
    private String projectId;
    private String userId;
    private String status;
    private String errorCode;
    private String errorMessage;
    private String resultVideoUri;
    private String resultAssetId;
    private Instant createdAt;
    private Instant updatedAt;

    public String getTaskId() { return taskId; }
    public void setTaskId(String taskId) { this.taskId = taskId; }
    public String getProjectId() { return projectId; }
    public void setProjectId(String projectId) { this.projectId = projectId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getErrorCode() { return errorCode; }
    public void setErrorCode(String errorCode) { this.errorCode = errorCode; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public String getResultVideoUri() { return resultVideoUri; }
    public void setResultVideoUri(String resultVideoUri) { this.resultVideoUri = resultVideoUri; }
    public String getResultAssetId() { return resultAssetId; }
    public void setResultAssetId(String resultAssetId) { this.resultAssetId = resultAssetId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
