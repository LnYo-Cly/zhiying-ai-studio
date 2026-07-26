package io.github.lnyocly.zhiying.generation.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.platform.openai.video.OpenAiVideoService;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoCreateRequest;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoResponse;
import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.generation.domain.GenerationTask;
import io.github.lnyocly.zhiying.generation.domain.GenerationTaskStatus;
import org.springframework.stereotype.Component;

/**
 * Video generation through ai4j's {@code IVideoService}. Vendor HTTP details stay inside the
 * SDK; this class only maps between the canonical task and the provider call.
 */
@Component
public class VideoGenerationAdapter {

    private final GenerationProviderProperties properties;
    private final ObjectMapper objectMapper;
    private final OpenAiVideoService videoService;

    public VideoGenerationAdapter(GenerationProviderProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        // The per-call (baseUrl, apiKey, ...) overloads still read the path suffix off
        // openAiConfig, so an empty Configuration NPEs. Host and key come per call.
        Configuration configuration = new Configuration();
        configuration.setOpenAiConfig(new OpenAiConfig());
        this.videoService = new OpenAiVideoService(configuration);
    }

    public boolean supports(String adapterModel) {
        GenerationProviderProperties.Provider provider = properties.provider(adapterModel);
        return provider != null && provider.usable();
    }

    /** Submit and return the provider-side task id. */
    public String submit(GenerationTask task) throws Exception {
        GenerationProviderProperties.Provider provider = requireProvider(task.model());
        JsonNode shot = readShot(task);

        VideoCreateRequest request = new VideoCreateRequest();
        request.setModel(provider.getModel());
        request.setPrompt(shot.path("prompt").asText("generation"));
        if (shot.hasNonNull("targetSeconds")) {
            // Chatfire rejects a numeric seconds ("cannot unmarshal number into ... of type string").
            request.setSeconds(String.valueOf(shot.get("targetSeconds").asInt()));
        }
        if (shot.hasNonNull("aspectRatio")) {
            request.setSize(shot.get("aspectRatio").asText());
        }

        VideoResponse response = videoService.create(provider.getBaseUrl(), provider.getApiKey(), request);
        if (response == null || response.getId() == null || response.getId().isBlank()) {
            throw new IllegalStateException("provider returned no video id");
        }
        return response.getId();
    }

    public VideoResponse poll(GenerationTask task) throws Exception {
        GenerationProviderProperties.Provider provider = requireProvider(task.model());
        return videoService.retrieve(provider.getBaseUrl(), provider.getApiKey(), task.providerTaskId());
    }

    /**
     * Providers disagree on status vocabulary; anything unrecognised stays RUNNING so a task
     * is never declared finished on a word we do not understand.
     */
    public static GenerationTaskStatus mapStatus(String providerStatus) {
        if (providerStatus == null) return GenerationTaskStatus.RUNNING;
        return switch (providerStatus.toLowerCase(java.util.Locale.ROOT)) {
            case "completed", "succeeded", "success", "done" -> GenerationTaskStatus.SUCCEEDED;
            case "failed", "error" -> GenerationTaskStatus.FAILED;
            case "cancelled", "canceled" -> GenerationTaskStatus.CANCELLED;
            case "queued", "pending" -> GenerationTaskStatus.SUBMITTED;
            default -> GenerationTaskStatus.RUNNING;
        };
    }

    private GenerationProviderProperties.Provider requireProvider(String adapterModel) {
        GenerationProviderProperties.Provider provider = properties.provider(adapterModel);
        if (provider == null || !provider.usable()) {
            throw new IllegalStateException("no usable generation provider configured for: " + adapterModel);
        }
        return provider;
    }

    private JsonNode readShot(GenerationTask task) throws Exception {
        String payload = task.requestPayloadJson();
        if (payload == null || payload.isBlank()) {
            throw new IllegalStateException("task has no request payload to submit");
        }
        return objectMapper.readTree(payload).path("referencePackage").path("shot");
    }
}
