package io.github.lnyocly.zhiying.domain.agent.model;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Parsed {@code ai_model_catalog.metadata_json.reasoning} block. Absence or an
 * invalid block means "not declared" and the runtime sends no reasoning parameter.
 */
public record ReasoningCapability(
        boolean supported,
        List<ThinkingLevel> levels,
        Dialect dialect,
        Map<ThinkingLevel, Integer> budgetTokens,
        int maxOutputTokensFloor
) {
    public static final int DEFAULT_MAX_OUTPUT_TOKENS_FLOOR = 8192;

    public enum Dialect {
        OPENAI_REASONING_EFFORT("openai_reasoning_effort"),
        ANTHROPIC_THINKING("anthropic_thinking");

        private final String wireValue;

        Dialect(String wireValue) {
            this.wireValue = wireValue;
        }

        public String wireValue() {
            return wireValue;
        }

        public static Dialect fromWire(String value) {
            if (value == null) {
                return null;
            }
            for (Dialect dialect : values()) {
                if (dialect.wireValue.equals(value.trim().toLowerCase(Locale.ROOT))) {
                    return dialect;
                }
            }
            return null;
        }
    }

    /** Lenient read for the request path: malformed declarations fail closed. */
    public static ReasoningCapability fromMetadata(Map<String, Object> metadata) {
        try {
            return parse(metadata, false);
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }

    /** Strict read for admin save: any malformed present block is invalid. */
    public static void validateMetadata(Map<String, Object> metadata) {
        parse(metadata, true);
    }

    /**
     * Resolve the effective level by walking DOWN from the requested level. A level
     * is usable only when it is declared and its thinking budget fits the output floor
     * (Anthropic requires thinking.budget_tokens &lt; max_tokens).
     */
    public ThinkingLevel effectiveLevel(ThinkingLevel requested) {
        if (!supported || requested == null || requested == ThinkingLevel.OFF) {
            return ThinkingLevel.OFF;
        }
        ThinkingLevel[] all = ThinkingLevel.values();
        for (int index = requested.ordinal(); index > 0; index--) {
            ThinkingLevel candidate = all[index];
            if (!levels.contains(candidate)) {
                continue;
            }
            if (dialect == Dialect.ANTHROPIC_THINKING) {
                Integer budget = budgetTokens.get(candidate);
                if (budget == null || budget >= maxOutputTokensFloor) {
                    continue;
                }
            }
            return candidate;
        }
        return ThinkingLevel.OFF;
    }

    public Integer budgetFor(ThinkingLevel level) {
        return budgetTokens.get(level);
    }

    public List<String> levelWires() {
        return levels.stream().map(ThinkingLevel::wireValue).toList();
    }

    private static ReasoningCapability parse(Map<String, Object> metadata, boolean strict) {
        if (metadata == null) {
            return null;
        }
        Object raw = metadata.get("reasoning");
        if (raw == null) {
            return null;
        }
        if (!(raw instanceof Map<?, ?> reasoning)) {
            invalid(strict, "reasoning must be an object");
            return null;
        }
        Object rawSupported = reasoning.get("supported");
        if (!(rawSupported instanceof Boolean supported)) {
            invalid(strict, "reasoning.supported must be boolean");
            return null;
        }
        if (!supported) {
            return null;
        }

        Object rawLevels = reasoning.get("levels");
        if (!(rawLevels instanceof List<?> levelValues) || levelValues.isEmpty()) {
            invalid(strict, "reasoning.levels must be a non-empty array");
            return null;
        }
        List<ThinkingLevel> levels = new ArrayList<>();
        Set<ThinkingLevel> seen = new HashSet<>();
        for (Object value : levelValues) {
            ThinkingLevel level = value instanceof String text ? ThinkingLevel.fromWire(text) : null;
            if (level == null || level == ThinkingLevel.OFF || !seen.add(level)) {
                invalid(strict, "reasoning.levels must contain distinct low/medium/high values");
                return null;
            }
            levels.add(level);
        }

        Object rawDialect = reasoning.get("dialect");
        Dialect dialect = rawDialect instanceof String text ? Dialect.fromWire(text) : null;
        if (dialect == null) {
            invalid(strict, "reasoning.dialect is invalid");
            return null;
        }

        Map<ThinkingLevel, Integer> budgets = new LinkedHashMap<>();
        Object rawBudgets = reasoning.get("budgetTokens");
        if (rawBudgets != null && !(rawBudgets instanceof Map<?, ?>)) {
            invalid(strict, "reasoning.budgetTokens must be an object");
            return null;
        }
        if (rawBudgets instanceof Map<?, ?> budgetValues) {
            for (ThinkingLevel level : levels) {
                Object value = budgetValues.get(level.wireValue());
                if (value == null) {
                    continue;
                }
                if (!(value instanceof Number number) || number.intValue() <= 0) {
                    invalid(strict, "reasoning.budgetTokens must contain positive integers");
                    return null;
                }
                budgets.put(level, number.intValue());
            }
        }
        if (dialect == Dialect.ANTHROPIC_THINKING
                && levels.stream().anyMatch(level -> !budgets.containsKey(level))) {
            invalid(strict, "reasoning.budgetTokens must cover every declared level");
            return null;
        }

        int floor = DEFAULT_MAX_OUTPUT_TOKENS_FLOOR;
        Object rawFloor = reasoning.get("maxOutputTokensFloor");
        if (rawFloor != null) {
            if (!(rawFloor instanceof Number number) || number.intValue() <= 0) {
                invalid(strict, "reasoning.maxOutputTokensFloor must be a positive integer");
                return null;
            }
            floor = number.intValue();
        }
        return new ReasoningCapability(true, List.copyOf(levels), dialect,
                Map.copyOf(budgets), floor);
    }

    private static void invalid(boolean strict, String message) {
        if (strict) {
            throw new IllegalArgumentException(message);
        }
    }
}
