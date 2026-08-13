package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FeatureFlagServiceTest {

    private final Map<String, Boolean> overrides = new HashMap<>();

    @Test
    void usesConfigDefaultWhenDatabaseHasNoOverride() {
        FeatureFlagCaseImpl service = new FeatureFlagCaseImpl(stubRepo(), true, true, true, false);

        assertTrue(service.enabled(FeatureFlagCaseImpl.REGISTRATION));
        assertFalse(service.enabled(FeatureFlagCaseImpl.GENERATION_API));
    }

    @Test
    void databaseOverrideWinsOverConfigDefault() {
        overrides.put(FeatureFlagCaseImpl.REGISTRATION, false);
        FeatureFlagCaseImpl service = new FeatureFlagCaseImpl(stubRepo(), true, true, true, false);

        assertFalse(service.enabled(FeatureFlagCaseImpl.REGISTRATION));
    }

    private FeatureFlagRepository stubRepo() {
        return new FeatureFlagRepository() {
            @Override
            public Boolean findOverride(String key) {
                return overrides.get(key);
            }

            @Override
            public FeatureFlagEntity findByKey(String key) {
                Boolean enabled = overrides.get(key);
                if (enabled == null) return null;
                Instant now = Instant.now();
                return new FeatureFlagEntity(key, enabled, "test", now, now);
            }

            @Override
            public List<FeatureFlagEntity> listAll() {
                return overrides.entrySet().stream()
                        .map(e -> {
                            Instant now = Instant.now();
                            return new FeatureFlagEntity(e.getKey(), e.getValue(), "test", now, now);
                        })
                        .toList();
            }

            @Override
            public void upsert(String key, boolean enabled, String updatedBy, Instant now) {
                overrides.put(key, enabled);
            }
        };
    }
}
