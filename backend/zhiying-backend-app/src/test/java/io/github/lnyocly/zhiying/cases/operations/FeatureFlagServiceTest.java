package io.github.lnyocly.zhiying.cases.operations;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FeatureFlagServiceTest {

    private final Map<String, Boolean> overrides = new HashMap<>();

    @Test
    void usesConfigDefaultWhenDatabaseHasNoOverride() {
        FeatureFlagCaseImpl service = new FeatureFlagCaseImpl(overrides::get, true, true, true, false);

        assertTrue(service.enabled(FeatureFlagCaseImpl.REGISTRATION));
        assertFalse(service.enabled(FeatureFlagCaseImpl.GENERATION_API));
    }

    @Test
    void databaseOverrideWinsOverConfigDefault() {
        overrides.put(FeatureFlagCaseImpl.REGISTRATION, false);
        FeatureFlagCaseImpl service = new FeatureFlagCaseImpl(overrides::get, true, true, true, false);

        assertFalse(service.enabled(FeatureFlagCaseImpl.REGISTRATION));
    }
}
