package io.github.lnyocly.zhiying.domain.studio.model.entity;

import java.time.Instant;

public class ProjectWorkspaceEntity {

    private String projectId;
    private String documentJson;
    private long revision;
    private long lastAppliedSeq;
    private String updatedBy;
    private Instant updatedAt;

    public ProjectWorkspaceEntity() {
    }

    public ProjectWorkspaceEntity(String projectId, String documentJson, long revision, Instant updatedAt) {
        this.projectId = projectId;
        this.documentJson = documentJson;
        this.revision = revision;
        this.updatedAt = updatedAt;
    }

    public String getProjectId() {
        return projectId;
    }

    public void setProjectId(String projectId) {
        this.projectId = projectId;
    }

    public String getUpdatedBy() { return updatedBy; }

    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }

    public String getDocumentJson() {
        return documentJson;
    }

    public void setDocumentJson(String documentJson) {
        this.documentJson = documentJson;
    }

    public long getRevision() {
        return revision;
    }

    public void setRevision(long revision) {
        this.revision = revision;
    }

    public long getLastAppliedSeq() {
        return lastAppliedSeq;
    }

    public void setLastAppliedSeq(long lastAppliedSeq) {
        this.lastAppliedSeq = lastAppliedSeq;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
