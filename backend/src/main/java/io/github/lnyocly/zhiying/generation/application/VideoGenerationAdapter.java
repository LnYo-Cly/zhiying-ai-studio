package io.github.lnyocly.zhiying.generation.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.generation.domain.GenerationTask;
import io.github.lnyocly.zhiying.generation.domain.GenerationTaskStatus;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * Video generation over the Volcano Ark async-task contract, which is what Chatfire actually
 * relays for the Seedance family (live-probed 2026-07-26):
 *
 * <pre>
 *   POST {base}api/v3/contents/generations/tasks  -> {"id":"cgt-..."}
 *   GET  {base}api/v3/contents/generations/tasks/{id}
 *        -> {"status":"succeeded","content":{"video_url":"...mp4?...(24h expiry)"}}
 * </pre>
 *
 * The OpenAI-style {@code POST /v1/videos} on the same relay accepts the request but returns
 * no task id, so it cannot be polled — do not switch back to it. ai4j 2.4.2 has no Ark video
 * client, hence the thin JDK HttpClient here; vendor details stay inside this adapter.
 */
@Component
public class VideoGenerationAdapter {

    /** Provider-side task snapshot, already normalized away from vendor field names. */
    public record ProviderTaskStatus(String status, String videoUrl, String errorMessage) {
    }

    private final GenerationProviderProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public VideoGenerationAdapter(GenerationProviderProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
    }

    public boolean supports(String adapterModel) {
        GenerationProviderProperties.Provider provider = properties.provider(adapterModel);
        return provider != null && provider.usable();
    }

    /** Submit and return the provider-side task id. */
    public String submit(GenerationTask task) throws Exception {
        GenerationProviderProperties.Provider provider = requireProvider(task.model());
        JsonNode shot = readShot(task);

        // Seedance takes duration/ratio as text commands appended to the prompt.
        StringBuilder text = new StringBuilder(shot.path("prompt").asText("generation"));
        if (shot.hasNonNull("targetSeconds")) {
            text.append(" --duration ").append(shot.get("targetSeconds").asInt());
        }
        if (shot.hasNonNull("aspectRatio")) {
            text.append(" --ratio ").append(shot.get("aspectRatio").asText());
        }
        ObjectNode content = objectMapper.createObjectNode();
        content.put("type", "text");
        content.put("text", text.toString());
        ArrayNode contents = objectMapper.createArrayNode();
        contents.add(content);
        ObjectNode body = objectMapper.createObjectNode();
        body.put("model", provider.getModel());
        body.set("content", contents);

        JsonNode response = call(provider, "POST", tasksUrl(provider, null), body.toString());
        String providerTaskId = response.path("id").asText("");
        if (providerTaskId.isBlank()) {
            throw new IllegalStateException("provider returned no task id: " + brief(response));
        }
        return providerTaskId;
    }

    public ProviderTaskStatus poll(GenerationTask task) throws Exception {
        GenerationProviderProperties.Provider provider = requireProvider(task.model());
        JsonNode response = call(provider, "GET", tasksUrl(provider, task.providerTaskId()), null);
        String status = response.path("status").asText(null);
        String videoUrl = response.path("content").path("video_url").asText(null);
        String error = response.hasNonNull("error") ? brief(response.get("error")) : null;
        return new ProviderTaskStatus(status, videoUrl, error);
    }

    /**
     * Providers disagree on status vocabulary; anything unrecognised stays RUNNING so a task
     * is never declared finished on a word we do not understand.
     */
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

    private JsonNode call(GenerationProviderProperties.Provider provider, String method, String url, String body) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(60))
                .header("Authorization", "Bearer " + provider.getApiKey())
                .header("Content-Type", "application/json");
        request = body == null
                ? request.GET()
                : request.method(method, HttpRequest.BodyPublishers.ofString(body));
        HttpResponse<String> response = httpClient.send(request.build(), HttpResponse.BodyHandlers.ofString());
        JsonNode json = objectMapper.readTree(response.body() == null || response.body().isBlank() ? "{}" : response.body());
        if (response.statusCode() >= 400) {
            throw new IllegalStateException("provider HTTP " + response.statusCode() + ": " + brief(json));
        }
        return json;
    }

    private static String tasksUrl(GenerationProviderProperties.Provider provider, String taskId) {
        String base = provider.getBaseUrl().endsWith("/") ? provider.getBaseUrl() : provider.getBaseUrl() + "/";
        String url = base + "api/v3/contents/generations/tasks";
        return taskId == null ? url : url + "/" + taskId;
    }

    private static String brief(JsonNode node) {
        String text = String.valueOf(node);
        return text.length() > 300 ? text.substring(0, 300) : text;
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
