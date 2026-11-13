package io.github.lnyocly.zhiying.domain.agent.model.entity;

import java.time.Instant;

/**
 * 一条项目级跨会话记忆（Y3-PR3 / G6）。
 *
 * <p>{@code score} 只在检索投影里有值（{@code similarity(text, query)}），不落库；
 * 列表接口按时间倒序返回时它是 {@code null}。
 */
public class AgentProjectMemoryEntity {

    private String id;
    private String projectId;
    private String workspaceId;
    private String userId;
    private String kind;
    private String text;
    private double confidence;
    private String sourceRunId;
    private String sourceSessionId;
    private String textHash;
    private Double score;
    private Instant deletedAt;
    private Instant createdAt;
    private Instant updatedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getProjectId() { return projectId; }
    public void setProjectId(String projectId) { this.projectId = projectId; }

    public String getWorkspaceId() { return workspaceId; }
    public void setWorkspaceId(String workspaceId) { this.workspaceId = workspaceId; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getKind() { return kind; }
    public void setKind(String kind) { this.kind = kind; }

    public String getText() { return text; }
    public void setText(String text) { this.text = text; }

    public double getConfidence() { return confidence; }
    public void setConfidence(double confidence) { this.confidence = confidence; }

    public String getSourceRunId() { return sourceRunId; }
    public void setSourceRunId(String sourceRunId) { this.sourceRunId = sourceRunId; }

    public String getSourceSessionId() { return sourceSessionId; }
    public void setSourceSessionId(String sourceSessionId) { this.sourceSessionId = sourceSessionId; }

    public String getTextHash() { return textHash; }
    public void setTextHash(String textHash) { this.textHash = textHash; }

    public Double getScore() { return score; }
    public void setScore(Double score) { this.score = score; }

    public Instant getDeletedAt() { return deletedAt; }
    public void setDeletedAt(Instant deletedAt) { this.deletedAt = deletedAt; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
