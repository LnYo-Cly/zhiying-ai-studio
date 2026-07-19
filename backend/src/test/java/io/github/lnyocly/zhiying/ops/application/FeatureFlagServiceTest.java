package io.github.lnyocly.zhiying.ops.application;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FeatureFlagServiceTest {

    private final Map<String, Boolean> overrides = new HashMap<>();

    @Test
    void usesConfigDefaultWhenDatabaseHasNoOverride() {
        FeatureFlagService service = new FeatureFlagService(overrides::get, true, true, true, false);

        assertTrue(service.enabled(FeatureFlagService.REGISTRATION));
        assertFalse(service.enabled(FeatureFlagService.GENERATION_API));
    }

    @Test
    void databaseOverrideWinsOverConfigDefault() {
        overrides.put(FeatureFlagService.REGISTRATION, false);
        FeatureFlagService service = new FeatureFlagService(overrides::get, true, true, true, false);

        assertFalse(service.enabled(FeatureFlagService.REGISTRATION));
    }
}
