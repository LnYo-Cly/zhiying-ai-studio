package io.github.lnyocly.zhiying.infrastructure.generation.adapter.port;

import io.github.lnyocly.ai4j.exception.AiAuthException;
import io.github.lnyocly.ai4j.exception.AiClientException;
import io.github.lnyocly.ai4j.exception.AiHttpException;
import io.github.lnyocly.ai4j.exception.AiRateLimitException;
import io.github.lnyocly.ai4j.exception.AiServerErrorException;
import io.github.lnyocly.ai4j.exception.AiTimeoutException;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationFailureCategory;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationProviderException;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Component
public class VideoGenerationPortAdapter implements VideoGenerationAdapter {
    private final io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter delegate;

    public VideoGenerationPortAdapter(
            io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter delegate
    ) {
        this.delegate = delegate;
    }

    @Override
    public String model() {
        return "seedance";
    }

    @Override
    public boolean supports(String model) {
        // The delegate resolves catalog model ids via ai_model_route plus the legacy
        // chatfire fallback; gating on the two legacy aliases here stranded every catalog
        // video model in QUEUED until timeout.
        return delegate.supports(model);
    }

    @Override
    public AdapterCapabilities capabilities() {
        return new AdapterCapabilities(true, true, true, true, true, 15, 4);
    }

    @Override
    public SubmittedTask submit(GenerationTask task) {
        try {
            return new SubmittedTask(delegate.submit(task));
        } catch (Exception exception) {
            throw translate(exception, GenerationOperation.SUBMIT);
        }
    }

    @Override
    public ProviderTaskStatus poll(GenerationTask task) {
        try {
            io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter.ProviderTaskStatus response = delegate.poll(task);
            GenerationTaskStatus status = io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter.mapStatus(response.status());
            List<ProviderCandidate> candidates = response.videoUrl() == null || response.videoUrl().isBlank()
                    ? List.of()
                    : List.of(new ProviderCandidate(
                            task.taskId() + "_c1", response.videoUrl(), null, null, null, Map.of(), null));
            GenerationError error = response.errorMessage() == null ? null
                    : new GenerationError("generation_provider_error", response.errorMessage(), false);
            return new ProviderTaskStatus(status, task.providerTaskId(), candidates, error);
        } catch (Exception exception) {
            throw translate(exception, GenerationOperation.POLL);
        }
    }

    @Override
    public NormalizedCandidate normalizeCandidate(ProviderCandidate candidate) {
        return new NormalizedCandidate(candidate.candidateId(), candidate.videoUri(), candidate.thumbnailUri(),
                candidate.tailFrameUri(), candidate.durationMs(), candidate.providerMetadata());
    }

    /** submit 与 poll 的语义不同：submit 结果未知时不允许盲重放，poll 是只读的可以重试。 */
    private enum GenerationOperation {
        SUBMIT,
        POLL
    }

    /**
     * 把 ai4j 传输/错误类型翻译成中立的 {@link GenerationProviderException}。分类只依据
     * 已编译 SDK 的真实类型与 HTTP 状态码，不按消息文本猜测；原异常整体作为 cause 保留。
     */
    private GenerationProviderException translate(Exception exception, GenerationOperation operation) {
        List<Throwable> chain = causeChain(exception);
        Map<String, Object> context = providerContext(chain);
        String operationCode = operation == GenerationOperation.SUBMIT ? "submit" : "poll";
        // 顶层消息保留 gateway 的 BYOK 归因前缀（"你的密钥（...）"）等展示信息。
        String detail = exception.getMessage() == null ? exception.toString() : exception.getMessage();

        if (hasCause(chain, AiRateLimitException.class)) {
            // provider 明确拒绝、没有开始执行：submit 可安全重试。
            return new GenerationProviderException(GenerationFailureCategory.ADAPTER, "generation_provider_rate_limited", true,
                    "video generation " + operationCode + " was rate limited: " + detail, context, exception);
        }
        if (hasCause(chain, AiAuthException.class)) {
            return new GenerationProviderException(GenerationFailureCategory.ADAPTER, "generation_provider_credential_rejected", false,
                    "video generation " + operationCode + " rejected the provider credential: " + detail, context, exception);
        }
        if (hasCause(chain, AiClientException.class)) {
            // 其余 4xx：请求本身被 provider 拒绝，重试无意义。
            return new GenerationProviderException(GenerationFailureCategory.USER_INPUT, "generation_provider_request_rejected", false,
                    "video generation " + operationCode + " request was rejected: " + detail, context, exception);
        }
        if (hasCause(chain, UnknownHostException.class)) {
            // 本判定依赖 VideoGenerationAdapter.configuration() 关闭了 307/308 重定向：
            // 不跟随重定向，DNS 失败只可能发生在首次连接，请求从未离开本机，submit 重放安全。
            // 若客户端改为跟随重定向，重定向目标的 DNS 失败会发生在原 POST 可能已到达 provider
            // 之后，这里就必须改为不可重试（由 VideoGenerationAdapterTest 固定该配置）。
            return new GenerationProviderException(GenerationFailureCategory.PLATFORM,
                    "generation_provider_unreachable", true,
                    "video generation " + operationCode + " could not resolve the provider host: " + detail,
                    context, exception);
        }
        if (hasCause(chain, AiServerErrorException.class) || hasCause(chain, AiTimeoutException.class)
                || hasCause(chain, IOException.class)) {
            return transientOrUnknown(operation, operationCode, detail, context, exception);
        }
        if (hasCause(chain, IllegalStateException.class)) {
            // 本仓 gateway 的边界前置失败（路由/配置缺失、响应缺少任务号）：不是用户输入。
            return new GenerationProviderException(GenerationFailureCategory.PLATFORM, "generation_provider_platform_error", false,
                    "video generation " + operationCode + " platform failure: " + detail, context, exception);
        }
        return transientOrUnknown(operation, operationCode, detail, context, exception);
    }

    /**
     * 传输层失败、5xx 或超时：操作是否已经到达 provider 不可判定。submit 不重放
     * （当前适配器没有经过验证的 provider 幂等边界）；poll 只读，可以重试。
     */
    private GenerationProviderException transientOrUnknown(GenerationOperation operation, String operationCode,
                                                           String detail, Map<String, Object> context, Exception exception) {
        boolean retryable = operation == GenerationOperation.POLL;
        String code = retryable ? "generation_provider_transient" : "provider_outcome_unknown";
        String message = retryable
                ? "video generation poll failed transiently and may be retried: " + detail
                : "video generation submit outcome is unknown after transport/5xx/timeout; not replayed: " + detail;
        return new GenerationProviderException(GenerationFailureCategory.PLATFORM, code, retryable, message, context, exception);
    }

    /** BYOK 归因包装等中间层会把 ai4j 根因藏在 cause 链，逐层查找真实信号。 */
    private static List<Throwable> causeChain(Throwable throwable) {
        List<Throwable> chain = new ArrayList<>();
        Throwable current = throwable;
        while (current != null && chain.size() < 16) {
            chain.add(current);
            current = current.getCause();
        }
        return chain;
    }

    private static boolean hasCause(List<Throwable> chain, Class<? extends Throwable> type) {
        for (Throwable candidate : chain) {
            if (type.isInstance(candidate)) {
                return true;
            }
        }
        return false;
    }

    /** 非密上下文：HTTP 状态码与最具体的异常类型名；不含 apiKey、URL 凭据或请求体。 */
    private static Map<String, Object> providerContext(List<Throwable> chain) {
        Map<String, Object> context = new LinkedHashMap<>();
        Throwable signal = chain.get(0);
        for (Throwable candidate : chain) {
            if (candidate instanceof AiHttpException httpException) {
                context.put("status", httpException.getStatusCode());
                signal = candidate;
                break;
            }
        }
        context.put("exception", signal.getClass().getSimpleName());
        return context;
    }
}
