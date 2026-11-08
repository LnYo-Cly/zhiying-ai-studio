package io.github.lnyocly.zhiying.infrastructure.generation.adapter.port;

import io.github.lnyocly.ai4j.exception.AiAuthException;
import io.github.lnyocly.ai4j.exception.AiClientException;
import io.github.lnyocly.ai4j.exception.AiRateLimitException;
import io.github.lnyocly.ai4j.exception.AiServerErrorException;
import io.github.lnyocly.ai4j.exception.AiTimeoutException;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationFailureCategory;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationProviderException;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.UnknownHostException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 端口适配器错误边界：把 ai4j 传输/错误类型翻译成中立的归因类别与可判定重试语义。
 * submit 结果未知不允许盲重放；poll 只读，传输/限流/5xx 可重试；4xx 请求被拒不可重试。
 */
class VideoGenerationPortAdapterTest {

    private final VideoGenerationAdapter gateway = mock(VideoGenerationAdapter.class);
    private final VideoGenerationPortAdapter adapter = new VideoGenerationPortAdapter(gateway);

    @Test
    void wrapped429SubmitRefusalIsRetryableAdapterFailure() throws Exception {
        when(gateway.submit(task())).thenThrow(new RuntimeException(
                "你的密钥（chatfire）调用失败：429 Too Many Requests",
                new AiRateLimitException(429, "Too Many Requests")));

        GenerationProviderException failure = assertThrows(GenerationProviderException.class,
                () -> adapter.submit(task()));

        assertEquals(GenerationFailureCategory.ADAPTER, failure.category());
        assertEquals("generation_provider_rate_limited", failure.code());
        assertTrue(failure.retryable());
        assertEquals(429, failure.providerContext().get("status"));
        assertEquals("AiRateLimitException", failure.providerContext().get("exception"));
        assertTrue(failure.getMessage().contains("你的密钥"),
                "BYOK 归因前缀必须保留在展示消息中");
    }

    @Test
    void submitServerErrorLeavesOutcomeUnknownAndIsNotReplayed() throws Exception {
        when(gateway.submit(task())).thenThrow(new AiServerErrorException(503, "upstream unavailable"));

        GenerationProviderException failure = assertThrows(GenerationProviderException.class,
                () -> adapter.submit(task()));

        assertEquals(GenerationFailureCategory.PLATFORM, failure.category());
        assertEquals("provider_outcome_unknown", failure.code());
        assertFalse(failure.retryable());
        assertEquals(503, failure.providerContext().get("status"));
        assertEquals("AiServerErrorException", failure.providerContext().get("exception"));
    }

    @Test
    void pollTimeoutIsRetryableReadFailure() throws Exception {
        when(gateway.poll(task())).thenThrow(new AiTimeoutException(504, "gateway timeout"));

        GenerationProviderException failure = assertThrows(GenerationProviderException.class,
                () -> adapter.poll(task()));

        assertEquals(GenerationFailureCategory.PLATFORM, failure.category());
        assertEquals("generation_provider_transient", failure.code());
        assertTrue(failure.retryable());
        assertEquals(504, failure.providerContext().get("status"));
    }

    @Test
    void invalidRequest4xxIsUserInputAndNotRetryable() throws Exception {
        when(gateway.submit(task())).thenThrow(new AiClientException(422, "prompt rejected"));

        GenerationProviderException failure = assertThrows(GenerationProviderException.class,
                () -> adapter.submit(task()));

        assertEquals(GenerationFailureCategory.USER_INPUT, failure.category());
        assertEquals("generation_provider_request_rejected", failure.code());
        assertFalse(failure.retryable());
        assertEquals(422, failure.providerContext().get("status"));
    }

    @Test
    void credentialFailureIsAdapterCategoryAndNotRetryable() throws Exception {
        when(gateway.submit(task())).thenThrow(new RuntimeException(
                "你的密钥（byok实例）调用失败：401 Unauthorized",
                new AiAuthException(401, "invalid api key")));

        GenerationProviderException failure = assertThrows(GenerationProviderException.class,
                () -> adapter.submit(task()));

        assertEquals(GenerationFailureCategory.ADAPTER, failure.category());
        assertEquals("generation_provider_credential_rejected", failure.code());
        assertFalse(failure.retryable());
        assertEquals(401, failure.providerContext().get("status"));
        assertTrue(failure.getMessage().contains("你的密钥（byok实例）"),
                "凭据归因必须指回用户自己的密钥");
    }

    @Test
    void unknownHostSubmitAndPollAreRetryableBecauseRequestNeverLeftHost() throws Exception {
        when(gateway.submit(task())).thenThrow(new UnknownHostException("video.example.invalid"));

        GenerationProviderException submitFailure = assertThrows(GenerationProviderException.class,
                () -> adapter.submit(task()));
        assertEquals(GenerationFailureCategory.PLATFORM, submitFailure.category());
        assertEquals("generation_provider_unreachable", submitFailure.code());
        assertTrue(submitFailure.retryable(), "DNS 解析失败时 submit 从未到达 provider，可安全重放");
        assertEquals("UnknownHostException", submitFailure.providerContext().get("exception"));

        when(gateway.poll(task())).thenThrow(new UnknownHostException("video.example.invalid"));
        GenerationProviderException pollFailure = assertThrows(GenerationProviderException.class,
                () -> adapter.poll(task()));
        assertEquals(GenerationFailureCategory.PLATFORM, pollFailure.category());
        assertEquals("generation_provider_unreachable", pollFailure.code());
        assertTrue(pollFailure.retryable(), "DNS 解析失败时 poll 可重试");
    }

    @Test
    void wrappedUnknownHostSubmitIsRetryableThroughCauseChain() throws Exception {
        when(gateway.submit(task())).thenThrow(new RuntimeException(
                "你的密钥（byok实例）调用失败：域名解析失败",
                new UnknownHostException("video.example.invalid")));

        GenerationProviderException failure = assertThrows(GenerationProviderException.class,
                () -> adapter.submit(task()));

        assertEquals(GenerationFailureCategory.PLATFORM, failure.category());
        assertEquals("generation_provider_unreachable", failure.code());
        assertTrue(failure.retryable());
        assertTrue(failure.getMessage().contains("你的密钥（byok实例）"),
                "BYOK 归因前缀必须保留在展示消息中");
    }

    @Test
    void unknownSubmitOutcomeIsDistinguishableFromRetryablePollTransportFailure() throws Exception {
        when(gateway.submit(task())).thenThrow(new IOException("connection reset"));

        GenerationProviderException submitFailure = assertThrows(GenerationProviderException.class,
                () -> adapter.submit(task()));
        assertEquals("provider_outcome_unknown", submitFailure.code());
        assertFalse(submitFailure.retryable(), "submit 没有经过验证的 provider 幂等边界，不允许重放");
        assertEquals("IOException", submitFailure.providerContext().get("exception"));

        when(gateway.poll(task())).thenThrow(new IOException("connection reset"));
        GenerationProviderException pollFailure = assertThrows(GenerationProviderException.class,
                () -> adapter.poll(task()));
        assertEquals("generation_provider_transient", pollFailure.code());
        assertTrue(pollFailure.retryable(), "poll 是只读操作，传输失败可重试");
        assertFalse(pollFailure.code().equals(submitFailure.code()),
                "submit 结果未知与可重试的读失败必须用不同 code 区分");
    }

    @Test
    void successfulDelegateCallsPassThroughUnchanged() throws Exception {
        when(gateway.submit(task())).thenReturn("provider-task-42");

        assertEquals("provider-task-42", adapter.submit(task()).providerTaskId());

        when(gateway.poll(task())).thenReturn(new VideoGenerationAdapter.ProviderTaskStatus(
                "succeeded", "https://cdn.example/out.mp4", null));
        var status = adapter.poll(task());

        assertEquals(GenerationTaskStatus.SUCCEEDED, status.status());
        assertEquals("provider-task-42", status.providerTaskId());
        assertEquals(1, status.candidates().size());
        assertEquals("https://cdn.example/out.mp4", status.candidates().get(0).videoUri());
        assertNull(status.error());
    }

    private static GenerationTask task() {
        return new GenerationTask("task-1", "project-1", "shot-1", "minimax-hailuo-2.3", 1,
                "idem-1", null, null, "{\"referencePackage\":{\"shot\":{\"prompt\":\"p\"}}}",
                "user-1", GenerationTaskStatus.SUBMITTED, "provider-task-42",
                null, null, null, null, null, 0, null);
    }
}
