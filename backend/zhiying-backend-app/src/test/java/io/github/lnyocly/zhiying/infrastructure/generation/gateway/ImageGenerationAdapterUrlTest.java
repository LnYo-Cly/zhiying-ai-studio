package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * The Grok gateway returns media links pointing at its own loopback address
 * (verified live 2026-08-19: {@code http://127.0.0.1:8000/v1/media/images/...}), which is
 * unreachable from this process. Those links must be rewritten onto the provider base URL,
 * which serves the same path.
 */
class ImageGenerationAdapterUrlTest {

    @Test
    void rewrites_loopback_host_onto_provider_base_url() {
        String rewritten = ImageGenerationAdapter.rewriteLoopbackHost(
                "http://127.0.0.1:8000/v1/media/images/img_abc",
                "http://117.55.234.40:8000/");
        assertEquals("http://117.55.234.40:8000/v1/media/images/img_abc", rewritten);
    }

    @Test
    void rewrites_localhost_and_keeps_query() {
        String rewritten = ImageGenerationAdapter.rewriteLoopbackHost(
                "http://localhost:8000/v1/media/images/img_abc?token=x",
                "https://gateway.example.com/");
        assertEquals("https://gateway.example.com/v1/media/images/img_abc?token=x", rewritten);
    }

    @Test
    void leaves_public_urls_untouched() {
        String url = "https://cdn.example.com/a.png";
        assertEquals(url, ImageGenerationAdapter.rewriteLoopbackHost(url, "http://117.55.234.40:8000/"));
    }

    @Test
    void leaves_data_uris_and_blank_base_untouched() {
        assertEquals("data:image/png;base64,AAA",
                ImageGenerationAdapter.rewriteLoopbackHost("data:image/png;base64,AAA", "http://x/"));
        assertEquals("http://127.0.0.1:8000/a.png",
                ImageGenerationAdapter.rewriteLoopbackHost("http://127.0.0.1:8000/a.png", ""));
    }
}
