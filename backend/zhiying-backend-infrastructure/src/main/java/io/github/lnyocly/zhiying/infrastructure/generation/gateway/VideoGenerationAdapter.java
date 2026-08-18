package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.grok.video.GrokVideoService;
import io.github.lnyocly.ai4j.platform.openai.video.OpenAiVideoService;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoCreateRequest;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoResponse;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.ai4j.service.IVideoService;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Video generation through ai4j's {@code IVideoService}. Every first-party gateway we
 * target creates tasks with {@code application/json}; the differences are paths and
 * parameter names, which ai4j models as per-vendor dialects.
 *
 * <p>Dialect selection follows the resolved provider instance:
 * <ul>
 *   <li>{@code grok} → {@link GrokVideoService}: {@code POST v1/videos/generations},
 *       poll {@code GET v1/videos/{request_id}} (verified live 2026-08-19; create returns
 *       only {@code request_id} and failures arrive with HTTP 200 + {@code error}).</li>
 *   <li>otherwise → {@link OpenAiVideoService}: {@code POST v1/videos}.</li>
 * </ul>
 */
@Component
public class VideoGenerationAdapter {

    public record ProviderTaskStatus(String status, String videoUrl, String errorMessage) {
    }

    private static final String GROK_INSTANCE = "grok";
    private static final String LEGACY_INSTANCE = "chatfire";

    private final IVideoService openAiVideoService;
    private final IVideoService grokVideoService;
    private final ObjectMapper objectMapper;
    private final ProviderResolver providerResolver;

    @Value("${zhiying.generation.providers.chatfire.base-url:${ZY_GEN_CHATFIRE_BASE_URL:https://api.chatfire.cn/}}")
    private String chatfireBaseUrl;

    @Value("${zhiying.generation.providers.chatfire.api-key:${ZY_GEN_CHATFIRE_API_KEY:}}")
    private String chatfireApiKey;

    @Value("${zhiying.generation.providers.chatfire.video-model:${ZY_GEN_CHATFIRE_VIDEO_MODEL:doubao-seedance-1-5-pro_480p}}")
    private String defaultVideoModel;

    public VideoGenerationAdapter(ObjectMapper objectMapper, ProviderResolver providerResolver) {
        this.objectMapper = objectMapper;
        this.providerResolver = providerResolver;
        Configuration configuration = new Configuration();
        configuration.setOpenAiConfig(new OpenAiConfig());
        this.openAiVideoService = new OpenAiVideoService(configuration);
        this.grokVideoService = new GrokVideoService(configuration);
    }

    public boolean supports(String adapterModel) {
        return resolve(adapterModel) != null;
    }

    /** Every targeted gateway accepts a first frame / reference images. */
    public boolean supportsImageToVideo() {
        return true;
    }

    /** Submit and return the provider-side task id. */
    public String submit(GenerationTask task) throws Exception {
        Resolved resolved = resolve(task.model());
        if (resolved == null) {
            throw new IllegalStateException("video generation provider is not configured");
        }
        JsonNode shot = readShot(task);

        VideoCreateRequest request = new VideoCreateRequest();
        request.setModel(upstreamModel(task, resolved));
        request.setPrompt(shot.path("prompt").asText("generation"));
        if (shot.hasNonNull("targetSeconds")) {
            request.setDurationSeconds(shot.get("targetSeconds").asInt());
        }
        if (shot.hasNonNull("aspectRatio")) {
            request.setAspectRatio(shot.get("aspectRatio").asText());
        }
        if (shot.hasNonNull("resolution")) {
            request.setResolution(shot.get("resolution").asText());
        }
        applyReferences(task, request);

        VideoResponse response = resolved.service()
                .create(resolved.baseUrl(), resolved.apiKey(), request);
        String taskId = response == null ? null : response.getTaskId();
        if (taskId == null || taskId.isBlank()) {
            String error = response == null ? null : response.getErrorMessage();
            throw new IllegalStateException("provider returned no video task id"
                    + (error == null ? "" : ": " + error));
        }
        return taskId;
    }

    public ProviderTaskStatus poll(GenerationTask task) throws Exception {
        Resolved resolved = resolve(task.model());
        if (resolved == null) {
            throw new IllegalStateException("video generation provider is not configured");
        }
        VideoResponse response = resolved.service()
                .retrieve(resolved.baseUrl(), resolved.apiKey(), task.providerTaskId());
        if (response == null) {
            return new ProviderTaskStatus(null, null, null);
        }
        // Grok reports task failures with HTTP 200 plus an error body, so a missing status
        // must not be read as "still running" when an error is present.
        String status = response.getStatus();
        String errorMessage = response.getErrorMessage();
        if (errorMessage != null && (status == null || status.isBlank())) {
            status = "failed";
        }
        return new ProviderTaskStatus(status, response.getVideoUrl(), errorMessage);
    }

    /**
     * Upstream model name. Routed instances use the catalog model id verbatim; the legacy
     * relay keeps its env-configured default because its ids differ from ours.
     */
    private String upstreamModel(GenerationTask task, Resolved resolved) {
        String model = task.model();
        if (resolved.routed() && model != null && !model.isBlank()) {
            return model;
        }
        return defaultVideoModel;
    }

    private Resolved resolve(String model) {
        if (providerResolver != null && model != null && !model.isBlank()) {
            ProviderResolver.ResolvedProvider routed =
                    providerResolver.resolveFor(model, "video", "generate", "video");
            if (routed != null) {
                return new Resolved(routed.id(), routed.baseUrl(), routed.apiKey(), serviceFor(routed.id()), true);
            }
        }
        if (providerResolver != null) {
            ProviderResolver.Lookup lookup = providerResolver.lookup(LEGACY_INSTANCE);
            ProviderResolver.ResolvedProvider provider = lookup.usableOrNull();
            if (provider != null) {
                return new Resolved(provider.id(), provider.baseUrl(), provider.apiKey(),
                        serviceFor(provider.id()), false);
            }
            if (!lookup.allowsEnvFallback()) {
                return null;
            }
        }
        if (chatfireApiKey != null && !chatfireApiKey.isBlank()
                && chatfireBaseUrl != null && !chatfireBaseUrl.isBlank()) {
            return new Resolved(LEGACY_INSTANCE, chatfireBaseUrl, chatfireApiKey,
                    openAiVideoService, false);
        }
        return null;
    }

    private IVideoService serviceFor(String instanceId) {
        return GROK_INSTANCE.equalsIgnoreCase(instanceId) ? grokVideoService : openAiVideoService;
    }

    private record Resolved(String instanceId, String baseUrl, String apiKey,
                            IVideoService service, boolean routed) {
    }

    public static GenerationTaskStatus mapStatus(String providerStatus) {
        if (providerStatus == null) return GenerationTaskStatus.RUNNING;
        return switch (providerStatus.toLowerCase(Locale.ROOT)) {
            case "completed", "succeeded", "success", "done" -> GenerationTaskStatus.SUCCEEDED;
            case "failed", "error", "expired" -> GenerationTaskStatus.FAILED;
            case "cancelled", "canceled" -> GenerationTaskStatus.CANCELLED;
            case "queued", "pending" -> GenerationTaskStatus.SUBMITTED;
            default -> GenerationTaskStatus.RUNNING;
        };
    }

    /**
     * Map {@code referencePackage.references} onto the neutral request: the first frame
     * becomes {@code inputImage} and the rest become {@code referenceImages}. Vendor field
     * naming happens inside the ai4j dialect, not here.
     */
    private void applyReferences(GenerationTask task, VideoCreateRequest request) throws Exception {
        String payload = task.requestPayloadJson();
        if (payload == null || payload.isBlank()) {
            return;
        }
        JsonNode refs = objectMapper.readTree(payload).path("referencePackage").path("references");
        if (!refs.isArray()) {
            return;
        }
        List<String> references = new ArrayList<>();
        for (JsonNode ref : refs) {
            String url = ref.path("url").asText("");
            if (url.isBlank()) {
                continue;
            }
            if ("first_frame".equals(ref.path("refType").asText("")) && request.getInputImage() == null) {
                request.setInputImage(url);
                continue;
            }
            references.add(url);
        }
        if (!references.isEmpty()) {
            request.setReferenceImages(references);
        }
    }

    private JsonNode readShot(GenerationTask task) throws Exception {
        String payload = task.requestPayloadJson();
        if (payload == null || payload.isBlank()) {
            throw new IllegalStateException("task has no request payload to submit");
        }
        return objectMapper.readTree(payload).path("referencePackage").path("shot");
    }
}
