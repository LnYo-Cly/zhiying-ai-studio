package io.github.lnyocly.zhiying.domain.identity.model.entity;

import java.time.Instant;

/**
 * 实例级 OIDC 提供方配置（`identity_oidc_provider`）。v1 无租户维度，见设计 §5.4。
 * <p>`autoProvision` / `emailLinkMode` 由 V76 建列，PR1 不读（账号策略留给 PR2）。
 */
public class OidcProviderEntity {

    private String id;
    private String code;
    private String displayName;
    private String issuer;
    private String clientId;
    private String clientSecretCipher;
    private String scopes;
    private String signingAlgs;
    private String allowedEmailDomains;
    private String enforceForDomains;
    private boolean autoProvision;
    private String emailLinkMode;
    private String defaultRole;
    private boolean fetchUserinfo;
    private boolean enabled;
    private Instant createdAt;
    private Instant updatedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }

    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }

    public String getIssuer() { return issuer; }
    public void setIssuer(String issuer) { this.issuer = issuer; }

    public String getClientId() { return clientId; }
    public void setClientId(String clientId) { this.clientId = clientId; }

    public String getClientSecretCipher() { return clientSecretCipher; }
    public void setClientSecretCipher(String clientSecretCipher) { this.clientSecretCipher = clientSecretCipher; }

    public String getScopes() { return scopes; }
    public void setScopes(String scopes) { this.scopes = scopes; }

    public String getSigningAlgs() { return signingAlgs; }
    public void setSigningAlgs(String signingAlgs) { this.signingAlgs = signingAlgs; }

    public String getAllowedEmailDomains() { return allowedEmailDomains; }
    public void setAllowedEmailDomains(String allowedEmailDomains) { this.allowedEmailDomains = allowedEmailDomains; }

    public String getEnforceForDomains() { return enforceForDomains; }
    public void setEnforceForDomains(String enforceForDomains) { this.enforceForDomains = enforceForDomains; }

    public boolean isAutoProvision() { return autoProvision; }
    public void setAutoProvision(boolean autoProvision) { this.autoProvision = autoProvision; }

    public String getEmailLinkMode() { return emailLinkMode; }
    public void setEmailLinkMode(String emailLinkMode) { this.emailLinkMode = emailLinkMode; }

    public String getDefaultRole() { return defaultRole; }
    public void setDefaultRole(String defaultRole) { this.defaultRole = defaultRole; }

    public boolean isFetchUserinfo() { return fetchUserinfo; }
    public void setFetchUserinfo(boolean fetchUserinfo) { this.fetchUserinfo = fetchUserinfo; }

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
