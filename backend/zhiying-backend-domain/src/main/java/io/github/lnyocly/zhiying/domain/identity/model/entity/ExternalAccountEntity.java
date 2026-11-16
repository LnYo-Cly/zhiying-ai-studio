package io.github.lnyocly.zhiying.domain.identity.model.entity;

import java.time.Instant;

/**
 * 外部身份映射（`identity_external_account`）。身份真键是 `(issuer, subject)`：
 * `sub` 只在同一 issuer 内唯一（裁决 #14）。`email`/`emailVerified` 是每次登录的观测值，不是身份键。
 */
public class ExternalAccountEntity {

    private String id;
    private String providerId;
    private String issuer;
    private String subject;
    private String userId;
    private String email;
    private boolean emailVerified;
    private Instant linkedAt;
    private Instant lastLoginAt;

    public ExternalAccountEntity() {
    }

    public ExternalAccountEntity(String id, String providerId, String issuer, String subject, String userId,
                                 String email, boolean emailVerified, Instant linkedAt, Instant lastLoginAt) {
        this.id = id;
        this.providerId = providerId;
        this.issuer = issuer;
        this.subject = subject;
        this.userId = userId;
        this.email = email;
        this.emailVerified = emailVerified;
        this.linkedAt = linkedAt;
        this.lastLoginAt = lastLoginAt;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getProviderId() { return providerId; }
    public void setProviderId(String providerId) { this.providerId = providerId; }

    public String getIssuer() { return issuer; }
    public void setIssuer(String issuer) { this.issuer = issuer; }

    public String getSubject() { return subject; }
    public void setSubject(String subject) { this.subject = subject; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }

    public boolean isEmailVerified() { return emailVerified; }
    public void setEmailVerified(boolean emailVerified) { this.emailVerified = emailVerified; }

    public Instant getLinkedAt() { return linkedAt; }
    public void setLinkedAt(Instant linkedAt) { this.linkedAt = linkedAt; }

    public Instant getLastLoginAt() { return lastLoginAt; }
    public void setLastLoginAt(Instant lastLoginAt) { this.lastLoginAt = lastLoginAt; }
}
