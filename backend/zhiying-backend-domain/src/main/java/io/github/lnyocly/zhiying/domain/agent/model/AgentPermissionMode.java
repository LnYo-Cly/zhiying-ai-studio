package io.github.lnyocly.zhiying.domain.agent.model;

/**
 * Session-scoped tool permission mode (contract §2.5). One three-value state replaces
 * the old boolean auto-approve toggle; the turn context carries it so the host tool
 * executor can refuse writes on the real execution path, not only in the UI.
 */
public enum AgentPermissionMode {
    /** Analyze/answer only: canvas/worldbook/timeline writes and generation are refused. */
    READ_ONLY("read_only"),
    /** Every write tool suspends for an explicit user decision. Default for new sessions. */
    REQUEST_APPROVAL("request_approval"),
    /** Authorized canvas operations apply automatically; generation/deletion keep their own confirmation. */
    AUTO("auto");

    public static final AgentPermissionMode DEFAULT = REQUEST_APPROVAL;

    private final String wireValue;

    AgentPermissionMode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    /** Unknown or missing wire values fall back to the safe default (request approval). */
    public static AgentPermissionMode fromWire(String value) {
        if (value == null || value.isBlank()) {
            return DEFAULT;
        }
        String trimmed = value.trim();
        for (AgentPermissionMode mode : values()) {
            if (mode.wireValue.equalsIgnoreCase(trimmed)) {
                return mode;
            }
        }
        return DEFAULT;
    }
}
