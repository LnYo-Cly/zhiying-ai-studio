package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.agnes.video.AgnesVideoService;
import io.github.lnyocly.ai4j.platform.grok.video.GrokVideoService;
import io.github.lnyocly.ai4j.platform.minimax.video.MinimaxVideoService;
import io.github.lnyocly.ai4j.platform.doubao.video.SeedanceVideoService;
import io.github.lnyocly.ai4j.platform.openai.video.OpenAiVideoService;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoCreateRequest;
import io.github.lnyocly.ai4j.platform.openai.video.entity.VideoResponse;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.ai4j.service.IVideoService;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import org.springframework.beans.factory.annotation.Autowired;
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
 *   <li>{@code minimax-video} → {@link MinimaxVideoService}: {@code POST v1/video_generation},
 *       poll {@code GET v1/query/video_generation?task_id=...}; ai4j maps MiniMax
 *       {@code Success}/{@code Fail} to {@code succeeded}/{@code failed} and exchanges
 *       {@code file_id} for a pre-signed {@code download_url} on success.</li>
 *   <li>{@code agnes} → {@link AgnesVideoService}: {@code POST v1/videos} with an Agnes body
 *       ({@code mode}/{@code first_frame}/{@code last_frame}/{@code images}/{@code audios}),
 *       poll {@code GET agnesapi?video_id=...&model_name=...}; the finished file lives at
 *       {@code metadata.url}.</li>
 *   <li>otherwise → {@link OpenAiVideoService}: {@code POST v1/videos}.</li>
 * </ul>
 */
@Component
public class VideoGenerationAdapter {

    public record ProviderTaskStatus(String status, String videoUrl, String errorMessage) {
    }

    private static final String GROK_INSTANCE = "grok";
    private static final String MINIMAX_VIDEO_INSTANCE = "minimax-video";
    private static final String AGNES_INSTANCE = "agnes";
    private static final String LEGACY_INSTANCE = "chatfire";

    private final IVideoService openAiVideoService;
    private final IVideoService grokVideoService;
    private final IVideoService minimaxVideoService;
    private final IVideoService seedanceVideoService;
    private final IVideoService agnesVideoService;
    private final ObjectMapper objectMapper;
    private final ProviderResolver providerResolver;

    @Value("${zhiying.generation.providers.chatfire.base-url:${ZY_GEN_CHATFIRE_BASE_URL:https://api.chatfire.cn/}}")
    private String chatfireBaseUrl;

    @Value("${zhiying.generation.providers.chatfire.api-key:${ZY_GEN_CHATFIRE_API_KEY:}}")
    private String chatfireApiKey;

    @Value("${zhiying.generation.providers.chatfire.video-model:${ZY_GEN_CHATFIRE_VIDEO_MODEL:doubao-seedance-1-5-pro_480p}}")
    private String defaultVideoModel;

    @Autowired
    public VideoGenerationAdapter(ObjectMapper objectMapper, ProviderResolver providerResolver) {
        this(objectMapper, providerResolver, new OpenAiVideoService(configuration()),
                new GrokVideoService(configuration()), new MinimaxVideoService(configuration()), new SeedanceVideoService(configuration()),
                new AgnesVideoService(configuration()));
    }

    /** Package-private so the redirect assumption can be pinned by a regression test. */
    static Configuration configuration() {
        Configuration configuration = new Configuration();
        // ai4j 默认 OkHttpClient 会跟随 307/308 并保留 POST method+body 重放。submit 不可盲重放，
        // 因此关闭重定向：DNS 失败只可能发生在首次连接，见 VideoGenerationPortAdapter 的 DNS 判定。
        // newBuilder() 保留 ai4j 的 connect/read/write 超时，只覆盖重定向开关。
        configuration.setOkHttpClient(configuration.getOkHttpClient().newBuilder()
                .followRedirects(false)
                .followSslRedirects(false)
                .build());
        configuration.setOpenAiConfig(new OpenAiConfig());
        configuration.setMinimaxConfig(new io.github.lnyocly.ai4j.config.MinimaxConfig());
        configuration.setDoubaoConfig(new io.github.lnyocly.ai4j.config.DoubaoConfig());
        return configuration;
    }

    /** Test seam: dialect services are injectable so routing can be asserted without HTTP. */
    VideoGenerationAdapter(ObjectMapper objectMapper, ProviderResolver providerResolver,
                           IVideoService openAiVideoService, IVideoService grokVideoService,
                           IVideoService minimaxVideoService) {
        this(objectMapper, providerResolver, openAiVideoService, grokVideoService, minimaxVideoService,
                new SeedanceVideoService(configuration()), new AgnesVideoService(configuration()));
    }

    VideoGenerationAdapter(ObjectMapper objectMapper, ProviderResolver providerResolver,
                           IVideoService openAiVideoService, IVideoService grokVideoService,
                           IVideoService minimaxVideoService, IVideoService seedanceVideoService) {
        this(objectMapper, providerResolver, openAiVideoService, grokVideoService, minimaxVideoService,
                seedanceVideoService, new AgnesVideoService(configuration()));
    }

    VideoGenerationAdapter(ObjectMapper objectMapper, ProviderResolver providerResolver,
                           IVideoService openAiVideoService, IVideoService grokVideoService,
                           IVideoService minimaxVideoService, IVideoService seedanceVideoService,
                           IVideoService agnesVideoService) {
        this.objectMapper = objectMapper;
        this.providerResolver = providerResolver;
        this.openAiVideoService = openAiVideoService;
        this.grokVideoService = grokVideoService;
        this.minimaxVideoService = minimaxVideoService;
        this.seedanceVideoService = seedanceVideoService;
        this.agnesVideoService = agnesVideoService;
    }

    public boolean supports(String adapterModel) {
        try {
            return resolve(adapterModel, null) != null;
        } catch (IllegalStateException deadRoute) {
            return false;
        }
    }

    /** Every targeted gateway accepts a first frame / reference images. */
    public boolean supportsImageToVideo() {
        return true;
    }

    /** Submit and return the provider-side task id. */
    public String submit(GenerationTask task) throws Exception {
        Resolved resolved = resolve(task.model(), task.ownerUserId());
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

        VideoResponse response;
        try {
            response = resolved.service()
                    .create(resolved.baseUrl(), resolved.apiKey(), request);
        } catch (Exception e) {
            throw ImageGenerationAdapter.attributeOwner(e, resolved.owner(), resolved.instanceId());
        }
        String taskId = response == null ? null : response.getTaskId();
        if (taskId == null || taskId.isBlank()) {
            String error = response == null ? null : response.getErrorMessage();
            String message = "provider returned no video task id" + (error == null ? "" : ": " + error);
            if (resolved.userOwned()) {
                message = "你的密钥（" + resolved.instanceId() + "）调用失败：" + message;
            }
            throw new IllegalStateException(message);
        }
        return taskId;
    }

    public ProviderTaskStatus poll(GenerationTask task) throws Exception {
        Resolved resolved = resolve(task.model(), task.ownerUserId());
        if (resolved == null) {
            throw new IllegalStateException("video generation provider is not configured");
        }
        VideoResponse response = resolved.service()
                .retrieve(resolved.baseUrl(), resolved.apiKey(), task.providerTaskId(),
                        upstreamModel(task, resolved));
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
        if (errorMessage != null && resolved.userOwned()) {
            errorMessage = "你的密钥（" + resolved.instanceId() + "）任务失败：" + errorMessage;
        }
        return new ProviderTaskStatus(status, response.getVideoUrl(), errorMessage);
    }

    /**
     * Upstream model name. Routed instances use the catalog model id verbatim; the legacy
     * relay keeps its env-configured default because its ids differ from ours. MiniMax is
     * the one direct API that names models differently from our catalog ids.
     */
    private String upstreamModel(GenerationTask task, Resolved resolved) {
        String model = task.model();
        if (resolved.routed() && model != null && !model.isBlank()) {
            return MINIMAX_VIDEO_INSTANCE.equalsIgnoreCase(resolved.instanceId())
                    && "minimax-hailuo-2.3".equals(model)
                    ? "MiniMax-Hailuo-2.3"
                    : model;
        }
        return defaultVideoModel;
    }

    private Resolved resolve(String model, String userId) {
        if (providerResolver != null && model != null && !model.isBlank()) {
            ProviderResolver.ResolvedProvider routed =
                    providerResolver.resolveFor(userId, model, "video", "generate", "video");
            if (routed != null) {
                return new Resolved(routed.id(), routed.baseUrl(), routed.apiKey(), serviceFor(routed.id()), true, routed.owner());
            }
        }
        if (providerResolver != null) {
            ProviderResolver.Lookup lookup = providerResolver.lookup(LEGACY_INSTANCE, userId);
            ProviderResolver.ResolvedProvider provider = lookup.usableOrNull();
            if (provider != null) {
                return new Resolved(provider.id(), provider.baseUrl(), provider.apiKey(),
                        serviceFor(provider.id()), false, provider.owner());
            }
            if (!lookup.allowsEnvFallback()) {
                return null;
            }
        }
        if (chatfireApiKey != null && !chatfireApiKey.isBlank()
                && chatfireBaseUrl != null && !chatfireBaseUrl.isBlank()) {
            return new Resolved(LEGACY_INSTANCE, chatfireBaseUrl, chatfireApiKey,
                    openAiVideoService, false, null);
        }
        return null;
    }

    private IVideoService serviceFor(String instanceId) {
        if (GROK_INSTANCE.equalsIgnoreCase(instanceId)) {
            return grokVideoService;
        }
        if (MINIMAX_VIDEO_INSTANCE.equalsIgnoreCase(instanceId)) {
            return minimaxVideoService;
        }
        if ("notoken-seedance".equalsIgnoreCase(instanceId)) {
            return seedanceVideoService;
        }
        if (AGNES_INSTANCE.equalsIgnoreCase(instanceId)) {
            return agnesVideoService;
        }
        return openAiVideoService;
    }

    private record Resolved(String instanceId, String baseUrl, String apiKey,
                            IVideoService service, boolean routed, String owner) {
        boolean userOwned() {
            return owner != null && owner.startsWith("user:");
        }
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
        List<String> audios = new ArrayList<>();
        for (JsonNode ref : refs) {
            String url = ref.path("url").asText("");
            if (url.isBlank()) {
                continue;
            }
            String refType = ref.path("refType").asText("");
            if ("first_frame".equals(refType) && request.getInputImage() == null) {
                request.setInputImage(url);
                continue;
            }
            if ("last_frame".equals(refType) && request.getLastFrame() == null) {
                request.setLastFrame(url);
                continue;
            }
            if ("audio".equals(refType)) {
                audios.add(url);
                continue;
            }
            references.add(url);
        }
        if (!references.isEmpty()) {
            request.setReferenceImages(references);
        }
        if (!audios.isEmpty()) {
            request.setReferenceAudios(audios);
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
