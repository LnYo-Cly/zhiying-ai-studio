package io.github.lnyocly.zhiying.trigger.http.support;

import jakarta.servlet.http.HttpServletRequest;
import cn.dev33.satoken.exception.SaTokenException;
import io.github.lnyocly.zhiying.api.error.ApiError;
import io.github.lnyocly.zhiying.api.error.ApiErrorEnvelope;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.error.ComposerError;
import io.github.lnyocly.zhiying.api.error.ComposerErrorEnvelope;
import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import io.github.lnyocly.zhiying.types.error.ServiceProblem;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.stream.Collectors;

@RestControllerAdvice
public class ApiExceptionHandler {

    @ExceptionHandler(ComposerProblem.class)
    public ResponseEntity<ComposerErrorEnvelope> handleComposerProblem(
            ComposerProblem problem,
            HttpServletRequest request
    ) {
        return ResponseEntity.status(problem.status())
                .body(new ComposerErrorEnvelope(false, new ComposerError(
                        problem.code(), problem.getMessage(), problem.retryable(), requestId(request), problem.details())));
    }

    @ExceptionHandler(ApiProblem.class)
    public ResponseEntity<ApiErrorEnvelope> handleApiProblem(
            ApiProblem problem,
            HttpServletRequest request
    ) {
        return response(problem.status(), problem.code(), problem.getMessage(), problem.retryable(), request);
    }

    @ExceptionHandler(ServiceProblem.class)
    public ResponseEntity<ApiErrorEnvelope> handleServiceProblem(
            ServiceProblem problem,
            HttpServletRequest request
    ) {
        return response(HttpStatus.valueOf(problem.statusCode()), problem.code(),
                problem.getMessage(), problem.retryable(), request);
    }

    @ExceptionHandler(SaTokenException.class)
    public ResponseEntity<ApiErrorEnvelope> handleSaToken(
            SaTokenException exception,
            HttpServletRequest request
    ) {
        return response(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期", false, request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorEnvelope> handleValidation(
            MethodArgumentNotValidException exception,
            HttpServletRequest request
    ) {
        String message = exception.getBindingResult().getFieldErrors().stream()
                .map(this::formatFieldError)
                .collect(Collectors.joining("; "));
        return response(HttpStatus.BAD_REQUEST, "invalid_request", message, false, request);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiErrorEnvelope> handleUnreadableBody(
            HttpMessageNotReadableException exception,
            HttpServletRequest request
    ) {
        return response(HttpStatus.BAD_REQUEST, "invalid_request", "请求体不是有效 JSON", false, request);
    }

    /** 缺必填参数（如签名 URL 少 signature）：走统一错误信封而非 Spring 裸 400。 */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ApiErrorEnvelope> handleMissingParam(
            MissingServletRequestParameterException exception,
            HttpServletRequest request
    ) {
        return response(HttpStatus.BAD_REQUEST, "param_missing",
                "缺少必填参数 " + exception.getParameterName(), false, request);
    }

    /** 参数类型不匹配（如 from=not-a-date）：走统一错误信封。 */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiErrorEnvelope> handleTypeMismatch(
            MethodArgumentTypeMismatchException exception,
            HttpServletRequest request
    ) {
        String expected = exception.getRequiredType() == null ? "" : "，应为 " + exception.getRequiredType().getSimpleName();
        return response(HttpStatus.BAD_REQUEST, "param_invalid",
                "参数 " + exception.getName() + " 格式不正确" + expected, false, request);
    }

    private String formatFieldError(FieldError error) {
        return error.getField() + ": " + error.getDefaultMessage();
    }

    private ResponseEntity<ApiErrorEnvelope> response(
            HttpStatus status,
            String code,
            String message,
            boolean retryable,
            HttpServletRequest request
    ) {
        Object requestAttribute = request.getAttribute(RequestIdFilter.REQUEST_ID_ATTRIBUTE);
        String requestId = requestAttribute == null ? request.getHeader(RequestIdFilter.REQUEST_ID_HEADER) : requestAttribute.toString();
        if (requestId == null || requestId.isBlank()) {
            requestId = "req_unknown";
        }
        return ResponseEntity.status(status)
                .body(new ApiErrorEnvelope(new ApiError(code, message, retryable, requestId)));
    }

    private String requestId(HttpServletRequest request) {
        Object requestAttribute = request.getAttribute(RequestIdFilter.REQUEST_ID_ATTRIBUTE);
        String requestId = requestAttribute == null ? request.getHeader(RequestIdFilter.REQUEST_ID_HEADER) : requestAttribute.toString();
        return requestId == null || requestId.isBlank() ? "req_unknown" : requestId;
    }
}
