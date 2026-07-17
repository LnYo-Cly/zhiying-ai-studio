package io.github.lnyocly.zhiying.generation.domain;

import com.fasterxml.jackson.annotation.JsonValue;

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

    @JsonValue
    public String value() {
        return value;
    }
}
