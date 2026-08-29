package io.github.lnyocly.zhiying.domain.music.model;

public enum MusicTaskStatus {
    QUEUED("queued"),
    RUNNING("running"),
    SUCCEEDED("succeeded"),
    FAILED("failed");

    private final String value;

    MusicTaskStatus(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }
}
