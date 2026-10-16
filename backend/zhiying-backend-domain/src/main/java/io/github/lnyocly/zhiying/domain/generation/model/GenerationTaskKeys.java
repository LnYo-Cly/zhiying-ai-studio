package io.github.lnyocly.zhiying.domain.generation.model;

/**
 * Idempotency-key vocabulary owned by the generation context. Prefixes are
 * minted in {@code GenerationTaskCaseImpl} ({@code agent_}) and
 * {@code GenerationDeadLetters} ({@code replay_}); derivation stays here so no
 * other context guesses the format.
 */
public final class GenerationTaskKeys {

    private GenerationTaskKeys() {
    }

    /** {@code agent_*} → agent, {@code replay_*} → replay, anything else → api. */
    public static String originOf(String idempotencyKey) {
        if (idempotencyKey == null) {
            return "api";
        }
        if (idempotencyKey.startsWith("agent_")) {
            return "agent";
        }
        if (idempotencyKey.startsWith("replay_")) {
            return "replay";
        }
        return "api";
    }

    /** Strips the outermost {@code agent_}/{@code replay_} prefix; null for non-agent keys. */
    public static String intentKeyOf(String idempotencyKey) {
        if (idempotencyKey == null) {
            return null;
        }
        if (idempotencyKey.startsWith("agent_")) {
            return idempotencyKey.substring("agent_".length());
        }
        if (idempotencyKey.startsWith("replay_")) {
            return idempotencyKey.substring("replay_".length());
        }
        return null;
    }
}
