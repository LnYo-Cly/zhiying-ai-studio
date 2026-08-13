package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.openai.video.OpenAiVideoService;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoCreateRequest;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoResponse;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Video generation through ai4j's built-in {@code OpenAiVideoService}, which sends
 * multipart/form-data to the OpenAI-style {@code /v1/videos} endpoint — the correct
 * format for Chatfire's video API (confirmed via Chatfire's Apifox documentation and
 * live end-to-end test 2026-07-27).
 *
 * <p>Platform-specific parameters (first_frame_image, input_reference, etc.) are passed
 * through {@code VideoCreateRequest.extraFields} / {@code fileFields}.
 */
@Component
public class VideoGenerationAdapter {

    public record ProviderTaskStatus(String status, String videoUrl, String errorMessage) {
    }

    private final OpenAiVideoService videoService;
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
        Configuration config = new Configuration();
        config.setOpenAiConfig(new OpenAiConfig());
        this.videoService = new OpenAiVideoService(config);
    }

    public boolean supports(String adapterModel) {
        return resolve() != null;
    }

    /**
     * Check if the adapter supports image-to-video references.
     * Seedance models support first_frame, last_frame, and input_reference.
     */
    public boolean supportsImageToVideo() {
        return true;  // Chatfire Seedance supports all reference types
    }

    /** Submit and return the provider-side task id. */
    public String submit(GenerationTask task) throws Exception {
        Credentials credentials = resolve();
        if (credentials == null) {
            throw new IllegalStateException("video generation provider is not configured (chatfire)");
        }
        JsonNode shot = readShot(task);

        VideoCreateRequest request = new VideoCreateRequest();
        request.setModel(defaultVideoModel);
        request.setPrompt(shot.path("prompt").asText("generation"));
        if (shot.hasNonNull("targetSeconds")) {
            request.setSeconds(shot.get("targetSeconds").asInt());
        }
        if (shot.hasNonNull("aspectRatio")) {
            request.setSize(shot.get("aspectRatio").asText());
        }

        applyReferenceImages(task, request);

        VideoResponse response = videoService.create(credentials.baseUrl(), credentials.apiKey(), request);
        if (response == null || response.getId() == null || response.getId().isBlank()) {
            throw new IllegalStateException("provider returned no video id: " + brief(response));
        }
        return response.getId();
    }

    public ProviderTaskStatus poll(GenerationTask task) throws Exception {
        Credentials credentials = resolve();
        if (credentials == null) {
            throw new IllegalStateException("video generation provider is not configured (chatfire)");
        }
        VideoResponse response = videoService.retrieve(credentials.baseUrl(), credentials.apiKey(), task.providerTaskId());
        String status = response == null ? null : response.getStatus();
        String videoUrl = response == null ? null : response.getVideoUrl();
        return new ProviderTaskStatus(status, videoUrl, null);
    }

    /**
     * Resolve video credentials DB-first: the admin-managed {@code chatfire} provider instance,
     * falling back to the legacy env {@code @Value} fields when the registry has no usable row.
     * ponytail: instance-based resolve (video is bound to a known provider, not model-routed);
     * each call reads live DB state, so admin edits take effect without a restart.
     */
    private Credentials resolve() {
        if (providerResolver != null) {
            ProviderResolver.ResolvedProvider provider = providerResolver.resolve("chatfire");
            if (provider != null && provider.usable()) {
                return new Credentials(provider.baseUrl(), provider.apiKey());
            }
        }
        if (chatfireApiKey != null && !chatfireApiKey.isBlank()
                && chatfireBaseUrl != null && !chatfireBaseUrl.isBlank()) {
            return new Credentials(chatfireBaseUrl, chatfireApiKey);
        }
        return null;
    }

    private record Credentials(String baseUrl, String apiKey) {
    }

    public static GenerationTaskStatus mapStatus(String providerStatus) {
        if (providerStatus == null) return GenerationTaskStatus.RUNNING;
        return switch (providerStatus.toLowerCase(java.util.Locale.ROOT)) {
            case "completed", "succeeded", "success", "done" -> GenerationTaskStatus.SUCCEEDED;
            case "failed", "error", "expired" -> GenerationTaskStatus.FAILED;
            case "cancelled", "canceled" -> GenerationTaskStatus.CANCELLED;
            case "queued", "pending" -> GenerationTaskStatus.SUBMITTED;
            default -> GenerationTaskStatus.RUNNING;
        };
    }

    /**
     * Read {@code referencePackage.references} from the task payload and populate
     * {@code VideoCreateRequest.extraFields} with platform-specific keys:
     * {@code first_frame_image}, {@code last_frame_image}, and {@code input_reference}
     * (a list of URLs). When the payload has no references, the request is unchanged
     * and the existing text-to-video flow proceeds normally.
     */
    @SuppressWarnings("unchecked")
    private void applyReferenceImages(GenerationTask task, VideoCreateRequest request) throws Exception {
        String payload = task.requestPayloadJson();
        if (payload == null || payload.isBlank()) {
            return;
        }
        JsonNode refs = objectMapper.readTree(payload).path("referencePackage").path("references");
        if (!refs.isArray()) {
            return;
        }
        Map<String, Object> extra = new HashMap<>();
        for (JsonNode ref : refs) {
            String type = ref.path("refType").asText("");
            String url = ref.path("url").asText("");
            if (url.isBlank()) {
                continue;
            }
            switch (type) {
                case "first_frame" -> extra.put("first_frame_image", url);
                case "last_frame" -> extra.put("last_frame_image", url);
                default -> {
                    List<String> list = (List<String>) extra.computeIfAbsent("input_reference", k -> new ArrayList<>());
                    list.add(url);
                }
            }
        }
        if (!extra.isEmpty()) {
            request.setExtraFields(extra);
        }
    }

    private JsonNode readShot(GenerationTask task) throws Exception {
        String payload = task.requestPayloadJson();
        if (payload == null || payload.isBlank()) {
            throw new IllegalStateException("task has no request payload to submit");
        }
        return objectMapper.readTree(payload).path("referencePackage").path("shot");
    }

    private static String brief(Object obj) {
        String text = String.valueOf(obj);
        return text.length() > 300 ? text.substring(0, 300) : text;
    }
}
