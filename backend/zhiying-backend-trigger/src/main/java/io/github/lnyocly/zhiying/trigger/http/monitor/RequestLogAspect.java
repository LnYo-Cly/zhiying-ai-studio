package io.github.lnyocly.zhiying.trigger.http.monitor;

import cn.dev33.satoken.stp.StpUtil;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.trigger.http.support.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;
import java.io.OutputStream;
import java.io.Reader;
import java.io.Writer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Captures mutating / failing / slow HTTP controller calls into {@link RequestLogStore}.
 * GET calls that succeed fast are skipped to avoid self-flooding (dashboard polls).
 */
@Aspect
@Component
public class RequestLogAspect {

    private static final Logger log = LoggerFactory.getLogger(RequestLogAspect.class);

    private static final Set<String> MUTATING = Set.of("POST", "PUT", "PATCH", "DELETE");
    /** 匿名 PV beacon：高流量且零诊断价值，短路后既不刷屏也不把登录用户 ID 写进日志。 */
    private static final String PAGE_VIEW_PATH = "/api/v1/public/telemetry/page-view";
    private static final long SLOW_MS = 1000;
    private static final int MAX_TEXT = 2000;
    private static final int MAX_STACK = 1500;
    private static final int STACK_FRAMES = 15;

    // ponytail: regex mask covers the common string-secret case; non-string sensitive values are not masked
    // OIDC 面（Y6-PR1 §6.7）：授权码、state/nonce、PKCE verifier、三种 token 与 client_secret
    // 都是凭据，不能进请求日志（管理端创建提供方的 POST body 里就有 clientSecret）。
    private static final Pattern SENSITIVE = Pattern.compile(
            "(\"(?:apiKey|apiKeyConfigured|password|secret|token|authorization|credential"
                    + "|code|state|nonce|code_verifier|id_token|refresh_token|access_token"
                    + "|clientSecret|client_secret)\"\\s*:\\s*)\"[^\"]*\"",
            Pattern.CASE_INSENSITIVE);

    private final RequestLogStore store;
    private final ObjectMapper mapper;

    public RequestLogAspect(RequestLogStore store) {
        this.store = store;
        this.mapper = new ObjectMapper();
        this.mapper.configure(SerializationFeature.FAIL_ON_EMPTY_BEANS, false);
    }

    @Around("execution(* io.github.lnyocly.zhiying.trigger.http..*Controller.*(..))")
    public Object around(ProceedingJoinPoint joinPoint) throws Throwable {
        RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
        if (!(attrs instanceof ServletRequestAttributes sra)) {
            return joinPoint.proceed(); // not an HTTP request
        }
        HttpServletRequest request = sra.getRequest();
        String method = request.getMethod();
        String path = request.getRequestURI();
        if (PAGE_VIEW_PATH.equals(path)) {
            return joinPoint.proceed();
        }
        String requestId = (String) request.getAttribute(RequestIdFilter.REQUEST_ID_ATTRIBUTE);
        String handler = joinPoint.getSignature().getDeclaringType().getSimpleName()
                + "." + joinPoint.getSignature().getName();
        String actor = currentActor();

        long start = System.nanoTime();
        Throwable thrown = null;
        Object result = null;
        try {
            result = joinPoint.proceed();
            return result;
        } catch (Throwable t) {
            thrown = t;
            throw t;
        } finally {
            record(joinPoint, sra, method, path, requestId, handler, actor, start, thrown, result);
        }
    }

    private void record(ProceedingJoinPoint joinPoint, ServletRequestAttributes sra,
                        String method, String path, String requestId, String handler,
                        String actor, long startNanos, Throwable thrown, Object result) {
        long durationMs = (System.nanoTime() - startNanos) / 1_000_000;

        boolean shouldLog = MUTATING.contains(method != null ? method.toUpperCase() : "")
                || thrown != null || durationMs > SLOW_MS;
        if (!shouldLog) {
            return;
        }

        int status = 0;
        String errorType = null;
        String errorMessage = null;
        String errorStack = null;
        String resultJson = null;
        if (thrown != null) {
            errorType = thrown.getClass().getName();
            errorMessage = thrown.getMessage();
            errorStack = truncate(stack(thrown), MAX_STACK);
            status = (thrown instanceof ApiProblem p) ? p.status().value() : 500;
        } else {
            try {
                HttpServletResponse resp = sra.getResponse();
                if (resp != null) {
                    status = resp.getStatus();
                }
            } catch (Exception ignore) {
                // best-effort status read
            }
            resultJson = truncate(mask(safeJson(result)), MAX_TEXT);
        }
        String argsJson = truncate(mask(safeArgsJson(joinPoint.getArgs())), MAX_TEXT);

        try {
            store.add(new RequestLog(
                    store.nextId(),
                    Instant.now(),
                    requestId,
                    method,
                    handler,
                    path,
                    actor,
                    status,
                    durationMs,
                    argsJson,
                    resultJson,
                    errorType,
                    errorMessage,
                    errorStack
            ));
        } catch (Exception e) {
            log.warn("failed to record request log: {}", e.toString());
        }
    }

    private String currentActor() {
        try {
            if (StpUtil.isLogin()) {
                return String.valueOf(StpUtil.getLoginId());
            }
        } catch (Exception ignore) {
            // no session / sa-token context
        }
        return null;
    }

    private String safeArgsJson(Object[] args) {
        if (args == null || args.length == 0) {
            return null;
        }
        try {
            List<Object> safe = new ArrayList<>(args.length);
            for (Object a : args) {
                if (a == null) {
                    safe.add(null);
                    continue;
                }
                if (isOpaque(a)) {
                    safe.add(String.valueOf(a));
                    continue;
                }
                try {
                    mapper.writeValueAsString(a); // probe: keep object only if it serializes
                    safe.add(a);
                } catch (Exception e) {
                    safe.add(String.valueOf(a));
                }
            }
            return mapper.writeValueAsString(safe);
        } catch (Exception e) {
            return null;
        }
    }

    private String safeJson(Object o) {
        if (o == null) {
            return null;
        }
        if (isOpaque(o)) {
            return String.valueOf(o);
        }
        try {
            return mapper.writeValueAsString(o);
        } catch (Exception e) {
            return String.valueOf(o);
        }
    }

    private boolean isOpaque(Object o) {
        return o instanceof HttpServletRequest || o instanceof HttpServletResponse
                || o instanceof InputStream || o instanceof OutputStream
                || o instanceof Reader || o instanceof Writer
                || o instanceof MultipartFile
                || o.getClass().getName().startsWith("org.springframework.");
    }

    private String mask(String json) {
        if (json == null) {
            return null;
        }
        return SENSITIVE.matcher(json).replaceAll("$1\"***\"");
    }

    private String truncate(String s, int max) {
        if (s == null) {
            return null;
        }
        return s.length() <= max ? s : s.substring(0, max);
    }

    private String stack(Throwable t) {
        StringBuilder sb = new StringBuilder();
        sb.append(t.toString()).append('\n');
        StackTraceElement[] frames = t.getStackTrace();
        int n = Math.min(frames.length, STACK_FRAMES);
        for (int i = 0; i < n; i++) {
            sb.append("\tat ").append(frames[i]).append('\n');
        }
        return sb.toString();
    }
}
