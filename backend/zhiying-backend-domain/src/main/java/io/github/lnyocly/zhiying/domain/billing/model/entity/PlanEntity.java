package io.github.lnyocly.zhiying.domain.billing.model.entity;

import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;

import java.util.Map;

public class PlanEntity {
    private String id;
    private String name;
    private int priceCents;
    private int creditsMonthly;
    private String modelTier;
    private int maxConcurrentGen;
    private boolean enabled;
    private int sortOrder;
    /** plan→feature 门（entitlements-v1）：缺键/非 true = 未开放。 */
    private Map<String, Boolean> entitlements;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public int getPriceCents() { return priceCents; }
    public void setPriceCents(int priceCents) { this.priceCents = priceCents; }
    public int getCreditsMonthly() { return creditsMonthly; }
    public void setCreditsMonthly(int creditsMonthly) { this.creditsMonthly = creditsMonthly; }
    public String getModelTier() { return modelTier; }
    public void setModelTier(String modelTier) { this.modelTier = modelTier; }
    public int getMaxConcurrentGen() { return maxConcurrentGen; }
    public void setMaxConcurrentGen(int maxConcurrentGen) { this.maxConcurrentGen = maxConcurrentGen; }
    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public int getSortOrder() { return sortOrder; }
    public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }
    public Map<String, Boolean> getEntitlements() { return entitlements; }
    public void setEntitlements(Map<String, Boolean> entitlements) { this.entitlements = entitlements; }

    public boolean isEntitled(EntitlementFlag flag) {
        return entitlements != null && Boolean.TRUE.equals(entitlements.get(flag.key()));
    }
}
