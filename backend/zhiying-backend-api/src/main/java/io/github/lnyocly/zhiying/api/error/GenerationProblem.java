package io.github.lnyocly.zhiying.api.error;

import org.springframework.http.HttpStatus;

public class GenerationProblem extends ApiProblem {

    public GenerationProblem(HttpStatus status, String code, String message, boolean retryable) {
        super(status, code, message, retryable);
    }
}
