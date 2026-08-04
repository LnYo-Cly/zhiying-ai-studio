package io.github.lnyocly.zhiying.domain.identity.model.entity;

import java.time.Instant;

public class UserEntity {

    private String id;
    private String email;
    private String emailNormalized;
    private String displayName;
    private String status;
    private String role = "user";
    private Instant createdAt;
    private Instant updatedAt;

    public UserEntity() {
    }

    public UserEntity(String id, String email, String emailNormalized, String displayName, String status, Instant createdAt, Instant updatedAt) {
        this(id, email, emailNormalized, displayName, status, "user", createdAt, updatedAt);
    }

    public UserEntity(String id, String email, String emailNormalized, String displayName, String status, String role, Instant createdAt, Instant updatedAt) {
        this.id = id;
        this.email = email;
        this.emailNormalized = emailNormalized;
        this.displayName = displayName;
        this.status = status;
        this.role = role;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getEmailNormalized() {
        return emailNormalized;
    }

    public void setEmailNormalized(String emailNormalized) {
        this.emailNormalized = emailNormalized;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getRole() {
        return role;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
