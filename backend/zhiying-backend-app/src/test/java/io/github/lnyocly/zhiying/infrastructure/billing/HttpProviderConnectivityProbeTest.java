package io.github.lnyocly.zhiying.infrastructure.billing;

import com.sun.net.httpserver.HttpServer;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe.ProbeResult;
import io.github.lnyocly.zhiying.infrastructure.billing.adapter.port.HttpProviderConnectivityProbe;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 协议感知连通性探测：HTTP 桩验证请求形态、状态映射与默认 SSRF/重定向防护。 */
class HttpProviderConnectivityProbeTest {

    // 本地桩服务在 127.0.0.1：放行回环仅用于验证协议/状态码映射，真实默认构造器另行测 SSRF 拦截。
    private final HttpProviderConnectivityProbe probe =
            new HttpProviderConnectivityProbe(null, address -> false);
    private final HttpProviderConnectivityProbe defaultProbe = new HttpProviderConnectivityProbe();
    private HttpServer server;

    @AfterEach
    void tearDown() {
        if (server != null) server.stop(0);
    }

    @Test
    void openaiProtocolProbesModelsEndpointWithBearer() {
        AtomicReference<String> auth = new AtomicReference<>();
        AtomicReference<String> path = new AtomicReference<>();
        server = start(200, auth, path);

        ProbeResult result = probe.probe("openai_chat_completions", baseUrl(), "sk-live");

        assertEquals(ProbeResult.Status.OK, result.status());
        assertEquals("Bearer sk-live", auth.get());
        assertEquals("/models", path.get());
        assertTrue(result.latencyMs() >= 0);
    }

    @Test
    void openaiResponsesProtocolSharesModelsEndpointWithBearer() {
        AtomicReference<String> auth = new AtomicReference<>();
        AtomicReference<String> path = new AtomicReference<>();
        server = start(200, auth, path);

        ProbeResult result = probe.probe("openai_responses", baseUrl(), "sk-live");

        assertEquals(ProbeResult.Status.OK, result.status());
        assertEquals("Bearer sk-live", auth.get());
        assertEquals("/models", path.get());
    }

    @Test
    void unauthorizedMapsToInvalidKey() {
        server = start(401, new AtomicReference<>(), new AtomicReference<>());

        ProbeResult result = probe.probe("openai_chat_completions", baseUrl(), "sk-bad");

        assertEquals(ProbeResult.Status.INVALID_KEY, result.status());
    }

    @Test
    void anthropicProtocolUsesApiKeyHeaderOnV1Models() {
        AtomicReference<String> apiKey = new AtomicReference<>();
        AtomicReference<String> path = new AtomicReference<>();
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
        server.createContext("/v1/models", exchange -> {
            apiKey.set(exchange.getRequestHeaders().getFirst("x-api-key"));
            path.set(exchange.getRequestURI().getPath());
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        server.start();

        ProbeResult result = probe.probe("anthropic_messages", baseUrl(), "sk-ant");

        assertEquals(ProbeResult.Status.OK, result.status());
        assertEquals("sk-ant", apiKey.get());
        assertEquals("/v1/models", path.get());
    }

    @Test
    void providerNativeReportsUnsupportedWithoutHttpCall() {
        ProbeResult result = probe.probe("provider_native", "http://127.0.0.1:1", "sk-x");

        assertEquals(ProbeResult.Status.UNSUPPORTED, result.status());
    }

    @Test
    void connectionRefusedMapsToUnreachable() {
        ProbeResult result = probe.probe("openai_chat_completions", "http://127.0.0.1:1", "sk-x");

        assertEquals(ProbeResult.Status.UNREACHABLE, result.status());
    }

    @Test
    void defaultProbeBlocksLoopbackPrivateMetadataAndMalformedUrlsBeforeConnecting() {
        AtomicReference<String> hit = new AtomicReference<>();
        server = start(200, hit, new AtomicReference<>());

        for (String blockedUrl : new String[]{
                baseUrl(),
                "http://169.254.169.254/latest/meta-data",
                "http://10.0.0.1/v1",
                "https://bad host",
                "https://"
        }) {
            ProbeResult result = defaultProbe.probe("openai_chat_completions", blockedUrl, "sk-x");
            assertEquals(ProbeResult.Status.UNREACHABLE, result.status(), blockedUrl);
        }
        assertEquals(null, hit.get(), "blocked loopback target must not receive any HTTP request");
    }

    @Test
    void probeDoesNotFollowRedirects() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/models", exchange -> {
            exchange.getResponseHeaders().add("Location", "http://169.254.169.254/latest/meta-data/");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.start();

        ProbeResult result = probe.probe("openai_chat_completions", baseUrl(), "sk-live");

        assertEquals(ProbeResult.Status.ERROR, result.status());
        assertTrue(result.message().contains("302"), result.message());
    }

    private String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    private static HttpServer start(int status, AtomicReference<String> auth, AtomicReference<String> path) {
        try {
            HttpServer http = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            http.createContext("/models", exchange -> {
                auth.set(exchange.getRequestHeaders().getFirst("Authorization"));
                path.set(exchange.getRequestURI().getPath());
                exchange.sendResponseHeaders(status, -1);
                exchange.close();
            });
            http.start();
            return http;
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
