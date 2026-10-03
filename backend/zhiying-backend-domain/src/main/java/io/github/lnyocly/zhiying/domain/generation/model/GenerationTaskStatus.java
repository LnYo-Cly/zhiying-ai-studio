package io.github.lnyocly.zhiying.domain.generation.model;

public enum GenerationTaskStatus {
    QUEUED("queued"),
    SUBMITTED("submitted"),
    RUNNING("running"),
    SUCCEEDED("succeeded"),
    FAILED("failed"),
    CANCELLED("cancelled");

    private final String value;

    GenerationTaskStatus(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }

    public boolean isTerminal() {
        return this == SUCCEEDED || this == FAILED || this == CANCELLED;
    }
}
