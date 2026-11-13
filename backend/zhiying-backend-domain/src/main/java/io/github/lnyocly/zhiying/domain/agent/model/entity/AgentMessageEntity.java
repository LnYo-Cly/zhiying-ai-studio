package io.github.lnyocly.zhiying.domain.agent.model.entity;

import java.time.Instant;

public class AgentMessageEntity {
    private String id;
    private String sessionId;
    private String userId;
    private String role;
    private String contentJson;
    private String partsJson;
    private Integer tokenInput;
    private Integer tokenOutput;
    private Integer cacheReadTokens;
    private Integer cacheCreationTokens;
    private Integer reasoningTokens;
    private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getSessionId() { return sessionId; }
    public void setSessionId(String sessionId) { this.sessionId = sessionId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }
    public String getContentJson() { return contentJson; }
    public void setContentJson(String contentJson) { this.contentJson = contentJson; }
    public String getPartsJson() { return partsJson; }
    public void setPartsJson(String partsJson) { this.partsJson = partsJson; }
    public Integer getTokenInput() { return tokenInput; }
    public void setTokenInput(Integer tokenInput) { this.tokenInput = tokenInput; }
    public Integer getTokenOutput() { return tokenOutput; }
    public void setTokenOutput(Integer tokenOutput) { this.tokenOutput = tokenOutput; }
    public Integer getCacheReadTokens() { return cacheReadTokens; }
    public void setCacheReadTokens(Integer cacheReadTokens) { this.cacheReadTokens = cacheReadTokens; }
    public Integer getCacheCreationTokens() { return cacheCreationTokens; }
    public void setCacheCreationTokens(Integer cacheCreationTokens) { this.cacheCreationTokens = cacheCreationTokens; }
    public Integer getReasoningTokens() { return reasoningTokens; }
    public void setReasoningTokens(Integer reasoningTokens) { this.reasoningTokens = reasoningTokens; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
