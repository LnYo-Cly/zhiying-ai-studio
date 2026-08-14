package io.github.lnyocly.zhiying.domain.operations.model.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class FeatureFlagEntity {
    private String key;
    private boolean enabled;
    private String updatedBy;
    private Instant createdAt;
    private Instant updatedAt;
}
