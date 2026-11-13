package io.github.lnyocly.zhiying.domain.agent.model;

import java.util.Locale;

/**
 * Model-neutral reasoning intensity. Values are ordered from weakest to strongest;
 * fallback always walks downward so a provider is never asked for more than the
 * user chose.
 */
public enum ThinkingLevel {
    OFF,
    LOW,
    MEDIUM,
    HIGH;

    public static ThinkingLevel fromWire(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    public String wireValue() {
        return name().toLowerCase(Locale.ROOT);
    }
}
