package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe.ProbeResult;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe.ProbeResult.Status;
import io.github.lnyocly.zhiying.infrastructure.library.storage.SafeUrlDownloader;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;
import java.util.function.Predicate;

/**
 * Protocol-aware credential connectivity probe. OpenAI-platform protocols
 * ({@code openai_chat_completions} / {@code openai_responses} — same platform,
 * different API surface) answer {@code GET {base}/models} with Bearer auth;
 * Anthropic-protocol platforms answer {@code GET {base}/v1/models} with x-api-key.
 * {@code provider_native} vendors authenticate per-vendor (e.g. Kling JWT signing,
 * not plain Bearer), so they report UNSUPPORTED rather than misreport a valid key
 * as INVALID_KEY.
 *
 * <p>Outbound probe targets are SSRF-guarded via {@link SafeUrlDownloader#isBlockedAddress}
 * and {@link HttpClient.Redirect#NEVER} so user-supplied BYOK base URLs cannot probe
 * loopback, RFC1918 private networks, or cloud metadata endpoints.
 */
@Component
public class HttpProviderConnectivityProbe implements ProviderConnectivityProbe {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(8);

    private final HttpClient client;
    private final Predicate<InetAddress> blocked;

    @Autowired
    public HttpProviderConnectivityProbe() {
        this(defaultClient(), SafeUrlDownloader::isBlockedAddress);
    }

    HttpProviderConnectivityProbe(HttpClient client) {
        this(client, SafeUrlDownloader::isBlockedAddress);
    }

    public HttpProviderConnectivityProbe(HttpClient client, Predicate<InetAddress> blocked) {
        this.client = client == null ? defaultClient() : client;
        this.blocked = blocked == null ? SafeUrlDownloader::isBlockedAddress : blocked;
    }

    private static HttpClient defaultClient() {
        return HttpClient.newBuilder()
                .connectTimeout(CONNECT_TIMEOUT)
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
    }

    @Override
    public ProbeResult probe(String protocol, String baseUrl, String apiKey) {
        String path = probePath(protocol);
        if (path == null) {
            return new ProbeResult(Status.UNSUPPORTED, "该平台协议暂不支持在线测试", 0);
        }
        long start = System.currentTimeMillis();
        try {
            URI uri = resolveSafeUri(baseUrl, path);
            if (uri == null) {
                return new ProbeResult(Status.UNREACHABLE, "端点地址不允许访问内网或本地地址", 0);
            }
            HttpRequest request = buildRequest(protocol, uri, apiKey);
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

    private URI resolveSafeUri(String baseUrl, String path) throws IOException {
        if (baseUrl == null || baseUrl.isBlank()) {
            throw new IllegalArgumentException("blank baseUrl");
        }
        String trimmed = baseUrl.trim();
        String base = trimmed.endsWith("/") ? trimmed.substring(0, trimmed.length() - 1) : trimmed;
        URI uri = URI.create(base + path);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            throw new IllegalArgumentException("unsupported scheme");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("missing host");
        }
        for (InetAddress address : InetAddress.getAllByName(host)) {
            if (blocked.test(address)) {
                return null;
            }
        }
        return uri;
    }

    private static String probePath(String protocol) {
        return switch (protocol == null ? "" : protocol) {
            case "openai_chat_completions", "openai_responses" -> "/models";
            case "anthropic_messages" -> "/v1/models";
            default -> null;
        };
    }

    private static HttpRequest buildRequest(String protocol, URI uri, String apiKey) {
        return switch (protocol) {
            case "openai_chat_completions", "openai_responses" -> HttpRequest.newBuilder(uri)
                    .timeout(REQUEST_TIMEOUT)
                    .header("Authorization", "Bearer " + apiKey)
                    .GET().build();
            case "anthropic_messages" -> HttpRequest.newBuilder(uri)
                    .timeout(REQUEST_TIMEOUT)
                    .header("x-api-key", apiKey)
                    .header("anthropic-version", "2023-06-01")
                    .GET().build();
            default -> throw new IllegalArgumentException("unsupported protocol");
        };
    }
}
