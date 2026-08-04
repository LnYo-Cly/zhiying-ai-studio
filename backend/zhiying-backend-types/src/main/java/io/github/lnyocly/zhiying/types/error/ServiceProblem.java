package io.github.lnyocly.zhiying.types.error;

/** Framework-neutral failure contract shared by adapters and delivery layers. */
public class ServiceProblem extends RuntimeException {

    private final int statusCode;
    private final String code;
    private final boolean retryable;

    public ServiceProblem(int statusCode, String code, String message, boolean retryable) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.retryable = retryable;
    }

    public int statusCode() {
        return statusCode;
    }

    public String code() {
        return code;
    }

    public boolean retryable() {
        return retryable;
    }
}
