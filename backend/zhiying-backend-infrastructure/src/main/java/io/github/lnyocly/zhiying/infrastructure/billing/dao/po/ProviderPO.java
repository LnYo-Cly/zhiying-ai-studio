package io.github.lnyocly.zhiying.infrastructure.billing.dao.po;

import java.time.Instant;

public class ProviderPO {
    private String id;
    private String platformCode;
    private String displayName;
    private String baseUrl;
    private String apiKeyCipher;
    private String credentialId;
    private int credentialCount;
    private boolean enabled;
    private int sortOrder;
    private Instant createdAt;
    private Instant updatedAt;
    /** 路由权重（同优先级内按权重轮询） */
    private Integer weight;
    /** 渠道名（admin 可读） */
    private String channelName;
    /** 路由 id */
    private String routeId;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getPlatformCode() { return platformCode; }
    public void setPlatformCode(String platformCode) { this.platformCode = platformCode; }
    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }
    public String getBaseUrl() { return baseUrl; }
    public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
    public String getApiKeyCipher() { return apiKeyCipher; }
    public void setApiKeyCipher(String apiKeyCipher) { this.apiKeyCipher = apiKeyCipher; }
    public String getCredentialId() { return credentialId; }
    public void setCredentialId(String credentialId) { this.credentialId = credentialId; }
    public int getCredentialCount() { return credentialCount; }
    public void setCredentialCount(int credentialCount) { this.credentialCount = credentialCount; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public int getSortOrder() { return sortOrder; }
    public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
    public Integer getWeight() { return weight; }
    public void setWeight(Integer weight) { this.weight = weight; }
    public String getChannelName() { return channelName; }
    public void setChannelName(String channelName) { this.channelName = channelName; }
    public String getRouteId() { return routeId; }
    public void setRouteId(String routeId) { this.routeId = routeId; }
}
