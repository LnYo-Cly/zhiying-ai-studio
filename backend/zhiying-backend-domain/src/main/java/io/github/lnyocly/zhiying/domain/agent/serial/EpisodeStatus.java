package io.github.lnyocly.zhiying.domain.agent.serial;

/** Episode-task fine status (P0 section 3). Persisted in the harness task metadata; no ai4j dependency. */
public enum EpisodeStatus {
    OPEN("open"),
    PLANNING("planning"),
    QUEUED("queued"),
    RUNNING("running"),
    REVIEW("review"),
    DONE("done"),
    CANCELLED("cancelled");

    private final String value;

    EpisodeStatus(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }

    public boolean isTerminal() {
        return this == DONE || this == CANCELLED;
    }

    public static EpisodeStatus fromValue(String value) {
        if (value == null) {
            return null;
        }
        for (EpisodeStatus status : values()) {
            if (status.value.equals(value)) {
                return status;
            }
        }
        return null;
    }
}
