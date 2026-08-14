package io.github.lnyocly.zhiying.domain.portal.model;

import java.time.Instant;

/**
 * Admin view of a {@code portal_announcement} row. {@code actionType}/{@code actionRef}
 * are either both null or both set (enforced by a DB check constraint and re-checked
 * in the use-case before write).
 */
public class AnnouncementEntity {

    private String id;
    private String label;
    private String body;
    private String actionType;
    private String actionRef;
    private Instant expiresAt;
    private boolean dismissible = true;
    private boolean enabled = true;
    private int sortOrder = 0;
    private Instant createdAt;
    private Instant updatedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getLabel() { return label; }
    public void setLabel(String label) { this.label = label; }

    public String getBody() { return body; }
    public void setBody(String body) { this.body = body; }

    public String getActionType() { return actionType; }
    public void setActionType(String actionType) { this.actionType = actionType; }

    public String getActionRef() { return actionRef; }
    public void setActionRef(String actionRef) { this.actionRef = actionRef; }

    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }

    public boolean isDismissible() { return dismissible; }
    public void setDismissible(boolean dismissible) { this.dismissible = dismissible; }

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }

    public int getSortOrder() { return sortOrder; }
    public void setSortOrder(int sortOrder) { this.sortOrder = sortOrder; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
