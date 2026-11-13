package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort.LlmUsageEvent;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.slf4j.MDC;
import org.springframework.stereotype.Component;

import java.time.Instant;

/**
 * Captures every LLM call at the port boundary (agent runtime + dial-tone fallback + context
 * compaction summarizer + story text generation) and records a usage event. Non-invasive: no
 * edits to the consuming use-cases.
 *
 * <p>Lives in the case module (not trigger): the pointcut and result matching need direct
 * access to the domain port types, which trigger must not import.
 *
 * <p>TTFT is still reserved (null); cache tokens are provider-reported read + write
 * buckets when the runtime result carries them.
 */
@Slf4j
@Aspect
@Component
@RequiredArgsConstructor
public class LlmUsageRecordingAspect {

    private final LlmUsagePort port;
    private final io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort currentUser;

    @Around(
            "execution(* io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort.chat(..)) " +
            "|| execution(* io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentDialTonePort.chat(..)) " +
            "|| execution(* io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentCompactionPort.chat(..)) " +
            "|| execution(* io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort.chat(..))"
    )
    public Object aroundLlmCall(ProceedingJoinPoint pjp) throws Throwable {
        long t0 = System.nanoTime();
        Object result;
        String errorType = null;
        String errorMessage = null;
        try {
            result = pjp.proceed();
        } catch (Throwable ex) {
            errorType = ex.getClass().getSimpleName();
            errorMessage = ex.getMessage();
            emit(pjp, null, errorType, errorMessage, t0);
            throw ex;
        }
        emit(pjp, result, null, null, t0);
        return result;
    }

    private void emit(ProceedingJoinPoint pjp, Object result, String errorType,
                      String errorMessage, long t0) {
        try {
            long totalMs = (System.nanoTime() - t0) / 1_000_000L;
            String status = errorType == null ? "ok" : "error";

            Long inputTokens = null;
            Long outputTokens = null;
            Long cacheTokens = null;
            String providerId = null;
            String modelId = null;
            String userId = null;
            Object[] args = pjp.getArgs();

            if (result instanceof AgentRuntimePort.AgentResult a) {
                inputTokens = a.inputTokens();
                outputTokens = a.outputTokens();
                cacheTokens = cacheTokens(a);
                if (args.length > 0 && args[0] instanceof AgentRuntimePort.ChatRequest req) {
                    userId = req.userId();
                    providerId = req.providerId();
                    modelId = req.modelId();
                }
            } else if (result instanceof AgentDialTonePort.ChatResult c) {
                inputTokens = toLong(c.inputTokens());
                outputTokens = toLong(c.outputTokens());
                providerId = c.providerId();
                modelId = c.modelId();
            } else if (result instanceof AgentCompactionPort.Result c) {
                inputTokens = toLong(c.inputTokens());
                outputTokens = toLong(c.outputTokens());
                providerId = c.providerId();
                modelId = c.modelId();
            } else if (result instanceof TextGenerationPort.ChatResult c) {
                inputTokens = toLong(c.inputTokens());
                outputTokens = toLong(c.outputTokens());
                providerId = c.providerId();
                modelId = c.modelId();
            }

            // Dial-tone / text port signature: (userId, modelId, userText, history[, operation]).
            if (args.length > 0 && args[0] instanceof String s) {
                userId = s;
            }
            // 压缩端口签名: (AgentCompactionPort.Request)。
            if (args.length > 0 && args[0] instanceof AgentCompactionPort.Request request) {
                userId = request.userId();
                providerId = request.providerId();
                modelId = request.modelId();
            }
            if (modelId == null && args.length > 1 && args[1] instanceof String s) {
                modelId = s;
            }
            if (userId == null) {
                try {
                    userId = currentUser.userId();
                } catch (Exception ignore) {
                    // no request/session context (e.g. async/system call)
                }
            }

            String requestId = MDC.get("requestId");
            String err = errorType == null ? null : errorType + ": " + safeMessage(errorMessage);
            port.record(new LlmUsageEvent(
                    0L, Instant.now(), requestId, userId, providerId, modelId,
                    inputTokens, outputTokens, cacheTokens, null, totalMs, status, err));
        } catch (Exception ignore) {
            // telemetry must never break the captured call
        }
    }

    /**
     * llm_usage_daily.cache_tokens is one column: provider-reported cache read +
     * cache write (creation). Both missing -> null (not 0): the channel did not
     * measure it. Sums only the buckets that were actually reported.
     */
    static Long cacheTokens(AgentRuntimePort.AgentResult result) {
        Long read = result.cacheReadInputTokens();
        Long creation = result.cacheCreationInputTokens();
        if (read == null && creation == null) {
            return null;
        }
        return (read == null ? 0L : read) + (creation == null ? 0L : creation);
    }

    private static Long toLong(Integer v) {
        return v == null ? null : v.longValue();
    }

    private static String safeMessage(String m) {
        return m == null ? "" : m;
    }
}
