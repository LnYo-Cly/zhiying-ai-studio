package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * Image generation over the happyapi relay, which exposes an OpenAI-compatible
 * {@code POST /v1/images/generations} contract for models such as gpt-image-2-pro,
 * grok-4.2-image, and gemini-3-pro-image.
 *
 * <pre>
 *   POST {base}v1/images/generations
 *   Authorization: Bearer {apiKey}
 *   { "model": "...", "prompt": "...", "n": 1, "size": "1024x1024" }
 *   -> { "data": [{ "url": "..." 或 "b64_json": "..." }] }
 * </pre>
 *
 * The adapter is synchronous (unlike {@link VideoGenerationAdapter}); image providers
 * return the asset in the same response. Vendor details stay inside this adapter.
 */
@Component
public class ImageGenerationAdapter implements ImageGenerationPort {

    private static final Logger log = LoggerFactory.getLogger(ImageGenerationAdapter.class);

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final StorageService storageService;

    @Value("${zhiying.generation.providers.image.api-key:${ZY_GEN_IMAGE_API_KEY:}}")
    private String apiKey;

    @Value("${zhiying.generation.providers.image.base-url:${ZY_GEN_IMAGE_BASE_URL:}}")
    private String baseUrl;

    @Value("${zhiying.generation.providers.chatfire-image.api-key:${ZY_GEN_CHATFIRE_IMAGE_API_KEY:}}")
    private String chatfireApiKey;

    @Value("${zhiying.generation.providers.chatfire-image.base-url:https://api.chatfire.cn/}")
    private String chatfireBaseUrl;

    public ImageGenerationAdapter(ObjectMapper objectMapper, StorageService storageService) {
        this.objectMapper = objectMapper;
        this.storageService = storageService;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
    }

    @Override
    public boolean isConfigured() {
        return apiKey != null && !apiKey.isBlank()
                && baseUrl != null && !baseUrl.isBlank();
    }

    @Override
    public boolean isEditConfigured() {
        return chatfireApiKey != null && !chatfireApiKey.isBlank()
                && chatfireBaseUrl != null && !chatfireBaseUrl.isBlank();
    }

    /**
     * Generate one or more images for the given prompt and return their URLs.
     *
     * <p>If the provider returns {@code b64_json} instead of a URL, the base64 payload is
     * re-wrapped as a data URI so callers always receive a single uniform "url" string.
     */
    @Override
    public List<String> generate(String model, String prompt, String size, int n) throws Exception {
        if (!isConfigured()) {
            throw new IllegalStateException("image generation provider is not configured");
        }

        ObjectNode body = objectMapper.createObjectNode();
        body.put("model", model);
        body.put("prompt", prompt);
        body.put("n", n);
        if (size != null && !size.isBlank()) {
            body.put("size", size);
        }

        HttpRequest request = HttpRequest.newBuilder(URI.create(imagesUrl()))
                .timeout(Duration.ofSeconds(120))
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        JsonNode json = objectMapper.readTree(
                response.body() == null || response.body().isBlank() ? "{}" : response.body());

        if (response.statusCode() >= 400) {
            throw new IllegalStateException("image provider HTTP " + response.statusCode() + ": " + brief(json));
        }

        return parseImageUrls(json).stream().map(this::persistImage).toList();
    }

    /**
     * Edit / transform an existing image using the chatfire provider, which accepts an
     * additional {@code image} field (base64 data URI or URL) on the same
     * {@code POST /v1/images/generations} contract.
     *
     * @return the first result URL (or base64 data URI) from the provider
     */
    @Override
    public String edit(String model, String prompt, String sourceImage, String size) throws Exception {
        if (!isEditConfigured()) {
            throw new IllegalStateException("chatfire image provider is not configured");
        }

        ObjectNode body = objectMapper.createObjectNode();
        body.put("model", model);
        body.put("prompt", prompt);
        body.put("image", sourceImage);
        if (size != null && !size.isBlank()) {
            body.put("size", size);
        }

        HttpRequest request = HttpRequest.newBuilder(URI.create(chatfireImagesUrl()))
                .timeout(Duration.ofSeconds(120))
                .header("Authorization", "Bearer " + chatfireApiKey)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        JsonNode json = objectMapper.readTree(
                response.body() == null || response.body().isBlank() ? "{}" : response.body());

        if (response.statusCode() >= 400) {
            throw new IllegalStateException(
                    "chatfire image provider HTTP " + response.statusCode() + ": " + brief(json));
        }

        List<String> urls = parseImageUrls(json);
        return persistImage(urls.get(0));
    }

    /**
     * Persist a provider-returned image URL or data URI to permanent storage.
     * Falls back to the original value if storage fails so generation is never blocked.
     */
    private String persistImage(String url) {
        try {
            if (url.startsWith("data:")) {
                // data:image/png;base64,XXXX
                int comma = url.indexOf(',');
                if (comma > 0) {
                    String header = url.substring(0, comma);
                    String b64 = url.substring(comma + 1);
                    String contentType = "image/png";
                    int semi = header.indexOf(';');
                    int slash = header.indexOf('/');
                    if (slash > 0 && semi > slash) {
                        contentType = header.substring(slash + 1, semi);
                        contentType = "image/" + contentType;
                    }
                    StorageService.StoredFile stored = storageService.storeFromBase64("generated", "image", b64, contentType);
                    return stored.storageUri();
                }
            } else {
                StorageService.StoredFile stored = storageService.storeFromUrl("generated", "image", url);
                return stored.storageUri();
            }
        } catch (Exception e) {
            log.warn("image storage failed, returning original url: {}", e.toString());
        }
        return url;
    }

    /**
     * Parse the common {@code { "data": [{ "url" | "b64_json" }] }} response envelope shared
     * by both providers. {@code b64_json} payloads are re-wrapped as data URIs.
     */
    private List<String> parseImageUrls(JsonNode json) {
        JsonNode dataArray = json.path("data");
        if (!dataArray.isArray() || dataArray.isEmpty()) {
            throw new IllegalStateException("image provider returned no data: " + brief(json));
        }

        List<String> urls = new ArrayList<>(dataArray.size());
        for (JsonNode item : dataArray) {
            String url = item.path("url").asText(null);
            if (url == null || url.isBlank()) {
                String b64 = item.path("b64_json").asText(null);
                if (b64 != null && !b64.isBlank()) {
                    url = "data:image/png;base64," + b64;
                }
            }
            if (url == null || url.isBlank()) {
                log.warn("image generation: data item without url or b64_json: {}", brief(item));
                continue;
            }
            urls.add(url);
        }

        if (urls.isEmpty()) {
            throw new IllegalStateException("image provider returned no usable images: " + brief(json));
        }
        return urls;
    }

    private String imagesUrl() {
        String base = baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
        return base + "v1/images/generations";
    }

    private String chatfireImagesUrl() {
        String base = chatfireBaseUrl.endsWith("/") ? chatfireBaseUrl : chatfireBaseUrl + "/";
        return base + "v1/images/generations";
    }

    private static String brief(JsonNode node) {
        String text = String.valueOf(node);
        return text.length() > 300 ? text.substring(0, 300) : text;
    }
}
