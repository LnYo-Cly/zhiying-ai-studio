package io.github.lnyocly.zhiying.common.api;

import org.springframework.http.HttpStatus;

public class GenerationProblem extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final boolean retryable;

    public GenerationProblem(HttpStatus status, String code, String message, boolean retryable) {
        super(message);
        this.status = status;
        this.code = code;
        this.retryable = retryable;
    }

    public HttpStatus status() {
        return status;
    }

    public String code() {
        return code;
    }

    public boolean retryable() {
        return retryable;
    }
}
