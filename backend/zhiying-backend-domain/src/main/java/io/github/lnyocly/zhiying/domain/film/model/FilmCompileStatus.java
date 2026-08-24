package io.github.lnyocly.zhiying.domain.film.model;

public enum FilmCompileStatus {
    QUEUED("queued"),
    RUNNING("running"),
    SUCCEEDED("succeeded"),
    FAILED("failed");

    private final String value;

    FilmCompileStatus(String value) {
        this.value = value;
    }

    public String value() {
        return value;
    }
}
