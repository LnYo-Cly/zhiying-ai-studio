package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.openai.image.OpenAiImageService;
import io.github.lnyocly.ai4j.platform.openai.image.entity.ImageData;
import io.github.lnyocly.ai4j.platform.openai.image.entity.ImageGeneration;
import io.github.lnyocly.ai4j.platform.openai.image.entity.ImageGenerationResponse;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogPort;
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
 * Image generation and editing through ai4j's {@code OpenAiImageService}.
 *
 * <p>Provider selection is route-first with <b>multi-channel failover</b>:
 * {@code ai_model_route} provides candidates ordered by priority + weight; each is
 * tried in order until one succeeds. Every attempt is logged to
 * {@code provider_call_log} (channel name, status, duration, error).
 *
 * <p>When no routes exist, the legacy single-instance resolution applies
 * (route → legacy instance → env bootstrap).
 */
@Component
public class ImageGenerationAdapter implements ImageGenerationPort {

    private static final Logger log = LoggerFactory.getLogger(ImageGenerationAdapter.class);

    private static final String LEGACY_GENERATE_INSTANCE = "happyapi-image";
    private static final String LEGACY_EDIT_INSTANCE = "chatfire";

    /** Maximum channels tried per call (failover cap). */
    private static final int MAX_FAILOVER_ATTEMPTS = 3;

    private final OpenAiImageService imageService;
    private final StorageService storageService;
    private final ProviderResolver providerResolver;
    private final ProviderCallLogPort callLog;

    @Value("${zhiying.generation.providers.image.api-key:${ZY_GEN_IMAGE_API_KEY:}}")
    private String apiKey;

    @Value("${zhiying.generation.providers.image.base-url:${ZY_GEN_IMAGE_BASE_URL:}}")
    private String baseUrl;

    @Value("${zhiying.generation.providers.chatfire-image.api-key:${ZY_GEN_CHATFIRE_IMAGE_API_KEY:}}")
    private String chatfireApiKey;

    @Value("${zhiying.generation.providers.chatfire-image.base-url:https://api.chatfire.cn/}")
    private String chatfireBaseUrl;

    public ImageGenerationAdapter(StorageService storageService, ProviderResolver providerResolver,
                                  ProviderCallLogPort callLog) {
        this.storageService = storageService;
        this.providerResolver = providerResolver;
        this.callLog = callLog;
        Configuration configuration = new Configuration();
        configuration.setOpenAiConfig(new OpenAiConfig());
        this.imageService = new OpenAiImageService(configuration);
    }

    // ── Failover framework ──────────────────────────────────────────────

    @FunctionalInterface
    private interface ChannelCall<T> {
        T execute(Credentials credentials) throws Exception;
    }

    /**
     * Multi-channel failover: get all candidate providers, try each in order.
     * Success returns immediately; all-fail throws the last exception.
     * Each attempt is logged with channel name and duration.
     */
    private <T> T withFailover(String model, String operation, ChannelCall<T> call) throws Exception {
        List<ProviderResolver.ResolvedProvider> candidates = resolveCandidates(model, operation);
        if (candidates.isEmpty()) {
            // No routes → legacy single-provider path (preserves existing behavior)
            Credentials legacy = resolveRouted(model, operation, LEGACY_GENERATE_INSTANCE, baseUrl, apiKey);
            if (legacy == null) throw new IllegalStateException("image provider is not configured");
            return call.execute(legacy);
        }
        Exception lastError = null;
        int attempts = Math.min(candidates.size(), MAX_FAILOVER_ATTEMPTS);
        for (int i = 0; i < attempts; i++) {
            ProviderResolver.ResolvedProvider candidate = candidates.get(i);
            Credentials credentials = new Credentials(candidate.baseUrl(), candidate.apiKey(), candidate.channelName());
            long start = System.currentTimeMillis();
            try {
                T result = call.execute(credentials);
                if (callLog != null) {
                    callLog.recordSuccess(model, "image", operation,
                            candidate.id(), candidate.channelName(), null,
                            System.currentTimeMillis() - start, null);
                }
                return result;
            } catch (Exception exception) {
                lastError = exception;
                log.warn("image channel [{}] failed (attempt {}/{}): {}",
                        candidate.channelName(), i + 1, attempts, exception.getMessage());
                if (callLog != null) {
                    callLog.recordFailure(model, "image", operation,
                            candidate.id(), candidate.channelName(), null,
                            exception.getClass().getSimpleName(), exception.getMessage(),
                            System.currentTimeMillis() - start, null);
                }
                // Continue to next channel
            }
        }
        throw lastError != null ? lastError : new IllegalStateException("all image channels exhausted");
    }

    private List<ProviderResolver.ResolvedProvider> resolveCandidates(String model, String operation) {
        if (providerResolver == null || model == null || model.isBlank()) return List.of();
        return providerResolver.resolveAllFor(model, "image", operation, "image");
    }

    // ── ImageGenerationPort implementation ──────────────────────────────

    @Override
    public boolean isConfigured() {
        return !resolveCandidates(null, "generate").isEmpty() || resolveGenerate(null) != null;
    }

    @Override
    public boolean isEditConfigured() {
        return !resolveCandidates(null, "generate").isEmpty() || resolveEdit(null) != null;
    }

    @Override
    public List<StorageService.StoredFile> generate(String projectId, String model, String prompt, String size, int n)
            throws Exception {
        return withFailover(model, "generate", credentials -> {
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
        });
    }

    @Override
    public List<StorageService.StoredFile> edit(String projectId, String model, String prompt,
                                                List<String> sourceImages, String maskImage, String size, int n,
                                                Double strength)
            throws Exception {
        return withFailover(model, "generate", credentials -> {
            int count = Math.max(1, Math.min(10, n));
            boolean gptImageFamily = model != null && model.startsWith("gpt-image");
            // gpt-image 系走标准 /v1/images/edits：image=URL/base64 数组（多参考图）+
            // 可选 mask（局部重绘），n 1~10 单次；旧 generations+image 形态会被忽略 n。
            // 其余渠道（happyapi grok）保留 generations + extraBody("image") 单源私有约定
            // （不支持 mask 与多源）。
            var builder = ImageGeneration.builder()
                    .model(model)
                    .prompt(prompt)
                    .n(count)
                    .size(blankToNull(size))
                    .responseFormat("url");
            ImageGenerationResponse response;
            if (gptImageFamily) {
                builder.extraBody("image", sourceImages);
                if (maskImage != null && !maskImage.isBlank()) {
                    builder.extraBody("mask", maskImage);
                }
                // 参考图遵循度（图生图）：strength 0.0~1.0，网关忽略该参数则无害。
                // ai4j 无一等字段，走 extraBody 顶层透传（@JsonAnyGetter）。
                if (strength != null) {
                    builder.extraBody("strength", strength);
                }
                response = imageService.edit(credentials.baseUrl(), credentials.apiKey(), builder.build());
            } else {
                String single = sourceImages.isEmpty() ? null : sourceImages.get(0);
                response = imageService.generate(credentials.baseUrl(), credentials.apiKey(),
                        builder.extraBody("image", single).build());
            }
            List<StorageService.StoredFile> results = new ArrayList<>();
            for (String url : extractImageUrls(response, credentials.baseUrl())) {
                results.add(persistImage(projectId, url));
            }
            return results;
        });
    }

    // ── URL normalization & persistence (unchanged) ─────────────────────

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

    // ── Legacy resolution (fallback when no routes exist) ──────────────

    private Credentials resolveGenerate(String model) {
        return resolveRouted(model, "generate", LEGACY_GENERATE_INSTANCE, baseUrl, apiKey);
    }

    private Credentials resolveEdit(String model) {
        return resolveRouted(model, "generate", LEGACY_EDIT_INSTANCE, chatfireBaseUrl, chatfireApiKey);
    }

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

    private record Credentials(String baseUrl, String apiKey, String channelName) {
        private Credentials(String baseUrl, String apiKey) {
            this(baseUrl, apiKey, null);
        }
    }
}
