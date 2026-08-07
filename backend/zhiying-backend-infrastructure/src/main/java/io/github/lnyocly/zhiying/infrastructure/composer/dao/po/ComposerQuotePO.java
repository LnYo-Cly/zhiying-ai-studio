package io.github.lnyocly.zhiying.infrastructure.composer.dao.po;

import java.time.Instant;

public class ComposerQuotePO {
    private String quoteId;
    private String userId;
    private String clientRequestId;
    private String draftFingerprint;
    private String draftJson;
    private String projectId;
    private String nodeId;
    private String modelId;
    private String modality;
    private String operation;
    private int estimatedCredits;
    private int balance;
    private Instant expiresAt;
    private String warningsJson;
    private Instant createdAt;

    public String getQuoteId() { return quoteId; }
    public void setQuoteId(String value) { quoteId = value; }
    public String getUserId() { return userId; }
    public void setUserId(String value) { userId = value; }
    public String getClientRequestId() { return clientRequestId; }
    public void setClientRequestId(String value) { clientRequestId = value; }
    public String getDraftFingerprint() { return draftFingerprint; }
    public void setDraftFingerprint(String value) { draftFingerprint = value; }
    public String getDraftJson() { return draftJson; }
    public void setDraftJson(String value) { draftJson = value; }
    public String getProjectId() { return projectId; }
    public void setProjectId(String value) { projectId = value; }
    public String getNodeId() { return nodeId; }
    public void setNodeId(String value) { nodeId = value; }
    public String getModelId() { return modelId; }
    public void setModelId(String value) { modelId = value; }
    public String getModality() { return modality; }
    public void setModality(String value) { modality = value; }
    public String getOperation() { return operation; }
    public void setOperation(String value) { operation = value; }
    public int getEstimatedCredits() { return estimatedCredits; }
    public void setEstimatedCredits(int value) { estimatedCredits = value; }
    public int getBalance() { return balance; }
    public void setBalance(int value) { balance = value; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant value) { expiresAt = value; }
    public String getWarningsJson() { return warningsJson; }
    public void setWarningsJson(String value) { warningsJson = value; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant value) { createdAt = value; }
}
