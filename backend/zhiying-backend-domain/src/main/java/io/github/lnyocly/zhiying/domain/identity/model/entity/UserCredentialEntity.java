package io.github.lnyocly.zhiying.domain.identity.model.entity;

import java.time.Instant;

public class UserCredentialEntity {

    private String userId;
    private String passwordHash;
    private Instant passwordUpdatedAt;

    public UserCredentialEntity() {
    }

    public UserCredentialEntity(String userId, String passwordHash, Instant passwordUpdatedAt) {
        this.userId = userId;
        this.passwordHash = passwordHash;
        this.passwordUpdatedAt = passwordUpdatedAt;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public Instant getPasswordUpdatedAt() {
        return passwordUpdatedAt;
    }

    public void setPasswordUpdatedAt(Instant passwordUpdatedAt) {
        this.passwordUpdatedAt = passwordUpdatedAt;
    }
}
