package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Locale;

/**
 * 反推提示词（P-backlog）：媒体（图/视频）→ 多模态 LLM → AI 绘画提示词。
 * 渠道优先经 {@link ProviderResolver} 解析（支持后台配置/禁用与 BYOK），
 * 仅数据库尚无实例行时回落 env 引导凭据；素材与请求收发复用 {@link OpenAiVisionChatClient}。
 */
@Service
public class ReversePromptCase {

    private static final String INSTRUCTION =
            "你是 AI 绘画提示词专家。根据给定的画面（图片或视频），反推一段可直接用于 AI 绘画/视频生成的中文提示词："
                    + "包含主体与外观、动作、景别与构图、环境场景、光线氛围、画面风格；视频额外描述镜头运动。"
                    + "只输出提示词本身，不要任何解释，120 字以内。";

    private final ObjectMapper mapper;
    private final StorageService storage;
    private final AssetRepository assets;
    private final ProviderResolver providerResolver;
    private final CurrentUserPort currentUser;
    private final String providerId;
    private final String fallbackBaseUrl;
    private final String fallbackApiKey;
    private final String model;

    @Autowired
    public ReversePromptCase(
            ObjectMapper mapper,
            StorageService storage,
            AssetRepository assets,
            ProviderResolver providerResolver,
            CurrentUserPort currentUser,
            @Value("${zhiying.vision.provider-id:" + OpenAiVisionChatClient.DEFAULT_PROVIDER_ID + "}") String providerId,
            @Value("${zhiying.agnes.base-url:${ZY_AGNES_BASE_URL:https://apihub.agnes-ai.com}}") String fallbackBaseUrl,
            @Value("${zhiying.agnes.api-key:${ZY_AGNES_API_KEY:}}") String fallbackApiKey,
            @Value("${zhiying.agnes.reverse-model:agnes-2.5-flash}") String model) {
        this.mapper = mapper;
        this.storage = storage;
        this.assets = assets;
        this.providerResolver = providerResolver;
        this.currentUser = currentUser;
        this.providerId = providerId;
        this.fallbackBaseUrl = fallbackBaseUrl;
        this.fallbackApiKey = fallbackApiKey;
        this.model = model;
    }

    public ReversePromptCase(
            ObjectMapper mapper,
            StorageService storage,
            ProviderResolver providerResolver,
            CurrentUserPort currentUser,
            String providerId,
            String fallbackBaseUrl,
            String fallbackApiKey,
            String model) {
        this(mapper, storage, null, providerResolver, currentUser, providerId, fallbackBaseUrl, fallbackApiKey, model);
    }

    public ReversePromptCase(ObjectMapper mapper, StorageService storage, String baseUrl, String apiKey, String model) {
        this(mapper, storage, null, null, null, OpenAiVisionChatClient.DEFAULT_PROVIDER_ID, baseUrl, apiKey, model);
    }

    public record ReverseRequest(String storageUri, String url, String kind) {
    }

    public String reverse(ReverseRequest request) {
        if (request == null) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "请求体不能为空", false);
        }
        OpenAiVisionChatClient.Endpoint endpoint = OpenAiVisionChatClient.resolveEndpoint(
                providerResolver, currentUser, providerId, fallbackBaseUrl, fallbackApiKey,
                "reverse_prompt_unconfigured", "反推提示词渠道未配置");
        String kind = request.kind() == null ? "image" : request.kind().toLowerCase(Locale.ROOT);
        String mediaUrl = OpenAiVisionChatClient.resolveMediaUrl(
                storage, assets, currentUser, request.storageUri(), request.url(), kind, "reverse_prompt_media");
        String mediaField = "video".equals(kind) ? "video_url" : "image_url";
        String text = OpenAiVisionChatClient.complete(
                mapper, endpoint, model, INSTRUCTION, mediaField, mediaUrl,
                400, Duration.ofSeconds(120), "reverse_prompt_upstream", "reverse_prompt_failed", "反推失败");
        if (text.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_GATEWAY, "reverse_prompt_empty", "模型未返回描述", true);
        }
        return text;
    }
}
