package io.github.lnyocly.zhiying.common.api;

import org.springframework.http.HttpStatus;

public class GenerationProblem extends ApiProblem {

    public GenerationProblem(HttpStatus status, String code, String message, boolean retryable) {
        super(status, code, message, retryable);
    }
}
