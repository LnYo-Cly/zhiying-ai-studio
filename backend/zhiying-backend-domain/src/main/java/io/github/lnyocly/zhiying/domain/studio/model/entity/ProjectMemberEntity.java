package io.github.lnyocly.zhiying.domain.studio.model.entity;

import java.time.Instant;

/** 项目成员行；userEmail/userDisplayName 仅列表查询时由 join 填充。 */
public class ProjectMemberEntity {

    private String projectId;
    private String userId;
    private String userEmail;
    private String userDisplayName;
    private String role;
    private Instant createdAt;

    public ProjectMemberEntity() {
    }

    public ProjectMemberEntity(String projectId, String userId, String role, Instant createdAt) {
        this.projectId = projectId;
        this.userId = userId;
        this.role = role;
        this.createdAt = createdAt;
    }

    public String getProjectId() { return projectId; }
    public void setProjectId(String projectId) { this.projectId = projectId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getUserEmail() { return userEmail; }
    public void setUserEmail(String userEmail) { this.userEmail = userEmail; }
    public String getUserDisplayName() { return userDisplayName; }
    public void setUserDisplayName(String userDisplayName) { this.userDisplayName = userDisplayName; }
    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
