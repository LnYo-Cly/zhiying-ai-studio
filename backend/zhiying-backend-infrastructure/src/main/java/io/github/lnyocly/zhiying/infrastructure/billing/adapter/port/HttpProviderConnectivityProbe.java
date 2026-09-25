package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe.ProbeResult;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe.ProbeResult.Status;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * Protocol-aware credential connectivity probe. OpenAI-platform protocols
 * ({@code openai_chat_completions} / {@code openai_responses} — same platform,
 * different API surface) answer {@code GET {base}/models} with Bearer auth;
 * Anthropic-protocol platforms answer {@code GET {base}/v1/models} with x-api-key.
 * {@code provider_native} vendors authenticate per-vendor (e.g. Kling JWT signing,
 * not plain Bearer), so they report UNSUPPORTED rather than misreport a valid key
 * as INVALID_KEY.
 */
@Component
public class HttpProviderConnectivityProbe implements ProviderConnectivityProbe {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(8);

    private final HttpClient client;

    public HttpProviderConnectivityProbe() {
        this(HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).build());
    }

    HttpProviderConnectivityProbe(HttpClient client) {
        this.client = client;
    }

    @Override
    public ProbeResult probe(String protocol, String baseUrl, String apiKey) {
        HttpRequest request = requestFor(protocol, baseUrl, apiKey);
        if (request == null) {
            return new ProbeResult(Status.UNSUPPORTED, "该平台协议暂不支持在线测试", 0);
        }
        long start = System.currentTimeMillis();
        try {
            int code = client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
            long latencyMs = System.currentTimeMillis() - start;
            if (code >= 200 && code < 300) {
                return new ProbeResult(Status.OK, "连接成功", latencyMs);
            }
            if (code == 401 || code == 403) {
                return new ProbeResult(Status.INVALID_KEY, "密钥无效或权限不足（HTTP " + code + "）", latencyMs);
            }
            return new ProbeResult(Status.ERROR, "端点返回 HTTP " + code, latencyMs);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new ProbeResult(Status.UNREACHABLE, "连接被中断", System.currentTimeMillis() - start);
        } catch (IOException | IllegalArgumentException e) {
            return new ProbeResult(Status.UNREACHABLE,
                    "无法连接：" + e.getClass().getSimpleName(), System.currentTimeMillis() - start);
        }
    }

    private static HttpRequest requestFor(String protocol, String baseUrl, String apiKey) {
        String base = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        return switch (protocol == null ? "" : protocol) {
            case "openai_chat_completions", "openai_responses" -> HttpRequest.newBuilder(URI.create(base + "/models"))
                    .timeout(REQUEST_TIMEOUT)
                    .header("Authorization", "Bearer " + apiKey)
                    .GET().build();
            case "anthropic_messages" -> HttpRequest.newBuilder(URI.create(base + "/v1/models"))
                    .timeout(REQUEST_TIMEOUT)
                    .header("x-api-key", apiKey)
                    .header("anthropic-version", "2023-06-01")
                    .GET().build();
            default -> null;
        };
    }
}
