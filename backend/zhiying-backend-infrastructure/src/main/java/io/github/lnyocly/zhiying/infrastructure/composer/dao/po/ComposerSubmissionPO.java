package io.github.lnyocly.zhiying.infrastructure.composer.dao.po;

import java.time.Instant;

public class ComposerSubmissionPO {
    private String submissionId;
    private String userId;
    private String clientRequestId;
    private String quoteId;
    private String draftFingerprint;
    private String draftJson;
    private String status;
    private String modality;
    private String taskId;
    private int reservedCredits;
    private int progress;
    private int attemptCount;
    private String resultJson;
    private String errorCode;
    private String errorMessage;
    private Instant createdAt;
    private Instant updatedAt;

    public String getSubmissionId() { return submissionId; }
    public void setSubmissionId(String value) { submissionId = value; }
    public String getUserId() { return userId; }
    public void setUserId(String value) { userId = value; }
    public String getClientRequestId() { return clientRequestId; }
    public void setClientRequestId(String value) { clientRequestId = value; }
    public String getQuoteId() { return quoteId; }
    public void setQuoteId(String value) { quoteId = value; }
    public String getDraftFingerprint() { return draftFingerprint; }
    public void setDraftFingerprint(String value) { draftFingerprint = value; }
    public String getDraftJson() { return draftJson; }
    public void setDraftJson(String value) { draftJson = value; }
    public String getStatus() { return status; }
    public void setStatus(String value) { status = value; }
    public String getModality() { return modality; }
    public void setModality(String value) { modality = value; }
    public String getTaskId() { return taskId; }
    public void setTaskId(String value) { taskId = value; }
    public int getReservedCredits() { return reservedCredits; }
    public void setReservedCredits(int value) { reservedCredits = value; }
    public int getProgress() { return progress; }
    public void setProgress(int value) { progress = value; }
    public int getAttemptCount() { return attemptCount; }
    public void setAttemptCount(int value) { attemptCount = value; }
    public String getResultJson() { return resultJson; }
    public void setResultJson(String value) { resultJson = value; }
    public String getErrorCode() { return errorCode; }
    public void setErrorCode(String value) { errorCode = value; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String value) { errorMessage = value; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant value) { createdAt = value; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant value) { updatedAt = value; }
}
