package io.github.lnyocly.zhiying.domain.operations.model.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class AuditLogEntity {
    private String id;
    private String actorUserId;
    private String action;
    private String target;
    private String result;
    private String requestId;
    private String metadata;
    private Instant createdAt;
}
