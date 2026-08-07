package io.github.lnyocly.zhiying.api.error;

import org.springframework.http.HttpStatus;

import java.util.Map;

public class ComposerProblem extends ApiProblem {
    private final Map<String, Object> details;

    public ComposerProblem(HttpStatus status, String code, String message, boolean retryable) {
        this(status, code, message, retryable, Map.of());
    }

    public ComposerProblem(
            HttpStatus status,
            String code,
            String message,
            boolean retryable,
            Map<String, Object> details
    ) {
        super(status, code, message, retryable);
        this.details = details == null ? Map.of() : Map.copyOf(details);
    }

    public Map<String, Object> details() {
        return details;
    }
}
