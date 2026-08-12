package io.github.lnyocly.zhiying.domain.operations.model.entity;

import java.time.Instant;

public class AuditLogEntity {

    private String id;
    private String actorUserId;
    private String action;
    private String target;
    private String result;
    private String requestId;
    private String metadata;
    private Instant createdAt;

    public AuditLogEntity(
            String id,
            String actorUserId,
            String action,
            String target,
            String result,
            String requestId,
            String metadata,
            Instant createdAt
    ) {
        this.id = id;
        this.actorUserId = actorUserId;
        this.action = action;
        this.target = target;
        this.result = result;
        this.requestId = requestId;
        this.metadata = metadata;
        this.createdAt = createdAt;
    }

    public String getId() {
        return id;
    }

    public String getActorUserId() {
        return actorUserId;
    }

    public String getAction() {
        return action;
    }

    public String getTarget() {
        return target;
    }

    public String getResult() {
        return result;
    }

    public String getRequestId() {
        return requestId;
    }

    public String getMetadata() {
        return metadata;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
