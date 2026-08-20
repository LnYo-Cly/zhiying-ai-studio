package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.openai.image.OpenAiImageService;
import io.github.lnyocly.ai4j.platform.openai.image.entity.ImageData;
import io.github.lnyocly.ai4j.platform.openai.image.entity.ImageGeneration;
import io.github.lnyocly.ai4j.platform.openai.image.entity.ImageGenerationResponse;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;

/**
 * Image generation and editing through ai4j's {@code OpenAiImageService}
 * ({@code POST {base}v1/images/generations}).
 *
 * <p>Provider selection is route-first: {@code ai_model_route} decides which provider
 * instance and credential serve this model, so adding an upstream is a data change rather
 * than a code change. Legacy instance ids stay as a fallback until their routes exist.
 *
 * <p>Editing uses the same generations endpoint with an extra {@code image} field —
 * verified against the Grok gateway on 2026-08-19, where {@code v1/images/edits} rejects
 * both JSON (400) and multipart (415).
 */
@Component
public class ImageGenerationAdapter implements ImageGenerationPort {

    private static final Logger log = LoggerFactory.getLogger(ImageGenerationAdapter.class);

    /** Legacy instance ids used when a model has no route row yet. */
    private static final String LEGACY_GENERATE_INSTANCE = "happyapi-image";
    private static final String LEGACY_EDIT_INSTANCE = "chatfire";

    private final OpenAiImageService imageService;
    private final StorageService storageService;
    private final ProviderResolver providerResolver;

    @Value("${zhiying.generation.providers.image.api-key:${ZY_GEN_IMAGE_API_KEY:}}")
    private String apiKey;

    @Value("${zhiying.generation.providers.image.base-url:${ZY_GEN_IMAGE_BASE_URL:}}")
    private String baseUrl;

    @Value("${zhiying.generation.providers.chatfire-image.api-key:${ZY_GEN_CHATFIRE_IMAGE_API_KEY:}}")
    private String chatfireApiKey;

    @Value("${zhiying.generation.providers.chatfire-image.base-url:https://api.chatfire.cn/}")
    private String chatfireBaseUrl;

    public ImageGenerationAdapter(StorageService storageService, ProviderResolver providerResolver) {
        this.storageService = storageService;
        this.providerResolver = providerResolver;
        Configuration configuration = new Configuration();
        configuration.setOpenAiConfig(new OpenAiConfig());
        this.imageService = new OpenAiImageService(configuration);
    }

    @Override
    public boolean isConfigured() {
        return resolveGenerate(null) != null;
    }

    @Override
    public boolean isEditConfigured() {
        return resolveEdit(null) != null;
    }

    @Override
    public List<StorageService.StoredFile> generate(String projectId, String model, String prompt, String size, int n)
            throws Exception {
        Credentials credentials = resolveGenerate(model);
        if (credentials == null) {
            throw new IllegalStateException("image generation provider is not configured");
        }
        ImageGeneration request = ImageGeneration.builder()
                .model(model)
                .prompt(prompt)
                .n(Math.max(1, n))
                .size(blankToNull(size))
                .responseFormat("url")
                .build();
        ImageGenerationResponse response =
                imageService.generate(credentials.baseUrl(), credentials.apiKey(), request);
        List<StorageService.StoredFile> results = new ArrayList<>();
        for (String url : extractImageUrls(response, credentials.baseUrl())) {
            results.add(persistImage(projectId, url));
        }
        return results;
    }

    @Override
    public StorageService.StoredFile edit(String projectId, String model, String prompt, String sourceImage, String size)
            throws Exception {
        Credentials credentials = resolveEdit(model);
        if (credentials == null) {
            throw new IllegalStateException("image edit provider is not configured");
        }
        ImageGeneration request = ImageGeneration.builder()
                .model(model)
                .prompt(prompt)
                .n(1)
                .size(blankToNull(size))
                .responseFormat("url")
                .extraBody("image", sourceImage)
                .build();
        ImageGenerationResponse response =
                imageService.generate(credentials.baseUrl(), credentials.apiKey(), request);
        List<String> urls = extractImageUrls(response, credentials.baseUrl());
        return persistImage(projectId, urls.get(0));
    }

    /**
     * Normalize provider results to absolute, reachable URLs (or data URIs).
     *
     * <p>The Grok gateway returns media links whose host is its own loopback address
     * ({@code http://127.0.0.1:8000/v1/media/images/...}), which is unreachable from this
     * process. Such links are rewritten onto the provider base URL, which serves the same
     * path (verified 2026-08-19).
     */
    private List<String> extractImageUrls(ImageGenerationResponse response, String providerBaseUrl) {
        List<ImageData> data = response == null ? null : response.getData();
        if (data == null || data.isEmpty()) {
            throw new IllegalStateException("image provider returned no data");
        }
        List<String> urls = new ArrayList<>(data.size());
        for (ImageData item : data) {
            String url = item.getUrl();
            if (url == null || url.isBlank()) {
                String b64 = item.getB64Json();
                if (b64 != null && !b64.isBlank()) {
                    urls.add("data:image/png;base64," + b64);
                }
                continue;
            }
            urls.add(rewriteLoopbackHost(url, providerBaseUrl));
        }
        if (urls.isEmpty()) {
            throw new IllegalStateException("image provider returned no usable images");
        }
        return urls;
    }

    static String rewriteLoopbackHost(String url, String providerBaseUrl) {
        if (url == null || url.isBlank() || providerBaseUrl == null || providerBaseUrl.isBlank()) {
            return url;
        }
        try {
            URI mediaUri = URI.create(url);
            String host = mediaUri.getHost();
            if (host == null || !(host.equals("127.0.0.1") || host.equals("localhost") || host.equals("::1"))) {
                return url;
            }
            URI base = URI.create(providerBaseUrl.endsWith("/") ? providerBaseUrl : providerBaseUrl + "/");
            if (base.getHost() == null) {
                return url;
            }
            StringBuilder rewritten = new StringBuilder();
            rewritten.append(base.getScheme() == null ? "http" : base.getScheme()).append("://").append(base.getHost());
            if (base.getPort() > 0) {
                rewritten.append(':').append(base.getPort());
            }
            rewritten.append(mediaUri.getRawPath() == null ? "" : mediaUri.getRawPath());
            if (mediaUri.getRawQuery() != null) {
                rewritten.append('?').append(mediaUri.getRawQuery());
            }
            return rewritten.toString();
        } catch (RuntimeException e) {
            log.warn("image url rewrite skipped: {}", e.toString());
            return url;
        }
    }

    /**
     * Persist a provider-returned image URL or data URI under the owning project.
     *
     * <p>Storage failures propagate: a result we cannot store cannot be registered as an
     * asset, and returning the volatile provider URL would only defer the breakage to the
     * moment the gateway link expires.
     */
    private StorageService.StoredFile persistImage(String projectId, String url) throws Exception {
        String owner = projectId == null || projectId.isBlank() ? "generated" : projectId;
        if (url.startsWith("data:")) {
            int comma = url.indexOf(',');
            if (comma <= 0) {
                throw new IllegalStateException("image provider returned a malformed data uri");
            }
            String header = url.substring(0, comma);
            String b64 = url.substring(comma + 1);
            String contentType = "image/png";
            int semi = header.indexOf(';');
            int slash = header.indexOf('/');
            if (slash > 0 && semi > slash) {
                contentType = "image/" + header.substring(slash + 1, semi);
            }
            return storageService.storeFromBase64(owner, "image", b64, contentType);
        }
        return storageService.storeFromUrl(owner, "image", url);
    }

    private Credentials resolveGenerate(String model) {
        return resolveRouted(model, "generate", LEGACY_GENERATE_INSTANCE, baseUrl, apiKey);
    }

    private Credentials resolveEdit(String model) {
        return resolveRouted(model, "generate", LEGACY_EDIT_INSTANCE, chatfireBaseUrl, chatfireApiKey);
    }

    /**
     * Route-first resolution: {@code ai_model_route} wins, then the legacy instance row,
     * then env bootstrap — and only when admin has no row for that instance at all.
     */
    private Credentials resolveRouted(String model, String operation, String legacyInstanceId,
                                      String envBaseUrl, String envApiKey) {
        if (providerResolver != null && model != null && !model.isBlank()) {
            ProviderResolver.ResolvedProvider routed =
                    providerResolver.resolveFor(model, "image", operation, "image");
            if (routed != null) {
                return new Credentials(routed.baseUrl(), routed.apiKey());
            }
        }
        if (providerResolver != null) {
            ProviderResolver.Lookup lookup = providerResolver.lookup(legacyInstanceId);
            ProviderResolver.ResolvedProvider provider = lookup.usableOrNull();
            if (provider != null) {
                return new Credentials(provider.baseUrl(), provider.apiKey());
            }
            if (!lookup.allowsEnvFallback()) {
                return null;
            }
        }
        if (envApiKey != null && !envApiKey.isBlank() && envBaseUrl != null && !envBaseUrl.isBlank()) {
            return new Credentials(envBaseUrl, envApiKey);
        }
        return null;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    private record Credentials(String baseUrl, String apiKey) {
    }
}
