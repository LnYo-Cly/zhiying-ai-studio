package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.JsonNode;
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
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 「解析→分镜」（G11）：媒体（图/视频）→ 多模态 LLM → 结构化镜头列表。
 * 渠道与素材解析复用 {@link OpenAiVisionChatClient}，优先走 {@link ProviderResolver}（含 BYOK）。
 */
@Service
public class ShotListParseCaseImpl implements IShotListParseCase {

    static final int MAX_SHOTS = 12;

    private static final String INSTRUCTION =
            "你是影视分镜分析师。把给定画面按镜头切分，输出 JSON 数组，每个元素一个镜头："
                    + "{\"title\": \"8字内镜头概括\", \"shotSize\": \"ECU|CU|MCU|MS|WS|EWS\", "
                    + "\"cameraMove\": \"static|pan|tilt|dolly-in|dolly-out|tracking|crane|handheld|orbit\", "
                    + "\"visual\": \"画面内容描述（构图、主体动作、光线氛围）\", \"dialogue\": \"台词或旁白（无则空串）\", "
                    + "\"sfx\": \"音效（无则空串）\", \"durationSeconds\": 数值秒数}。"
                    + "按画面时间顺序，最多 " + MAX_SHOTS + " 个镜头；只输出 JSON 数组本身，不要解释、不要代码块标记。";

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
    public ShotListParseCaseImpl(
            ObjectMapper mapper,
            StorageService storage,
            AssetRepository assets,
            ProviderResolver providerResolver,
            CurrentUserPort currentUser,
            @Value("${zhiying.vision.provider-id:" + OpenAiVisionChatClient.DEFAULT_PROVIDER_ID + "}") String providerId,
            @Value("${zhiying.agnes.base-url:${ZY_AGNES_BASE_URL:https://apihub.agnes-ai.com}}") String fallbackBaseUrl,
            @Value("${zhiying.agnes.api-key:${ZY_AGNES_API_KEY:}}") String fallbackApiKey,
            @Value("${zhiying.agnes.shotlist-model:agnes-2.5-flash}") String model) {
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

    public ShotListParseCaseImpl(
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

    public ShotListParseCaseImpl(ObjectMapper mapper, StorageService storage, String baseUrl, String apiKey, String model) {
        this(mapper, storage, null, null, null, OpenAiVisionChatClient.DEFAULT_PROVIDER_ID, baseUrl, apiKey, model);
    }

    @Override
    public ShotListResult parse(ShotListRequest request) {
        if (request == null) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "请求体不能为空", false);
        }
        OpenAiVisionChatClient.Endpoint endpoint = OpenAiVisionChatClient.resolveEndpoint(
                providerResolver, currentUser, providerId, fallbackBaseUrl, fallbackApiKey,
                "shot_list_unconfigured", "解析分镜渠道未配置");
        String kind = request.kind() == null ? "video" : request.kind().toLowerCase(Locale.ROOT);
        String mediaUrl = OpenAiVisionChatClient.resolveMediaUrl(
                storage, assets, currentUser, request.storageUri(), request.url(), kind, "shot_list_media");
        String mediaField = "video".equals(kind) ? "video_url" : "image_url";
        String text = OpenAiVisionChatClient.complete(
                mapper, endpoint, model, INSTRUCTION, mediaField, mediaUrl,
                2400, Duration.ofSeconds(180), "shot_list_upstream", "shot_list_failed", "解析分镜失败");
        List<ShotItem> shots = parseShots(text, mapper);
        if (shots.isEmpty()) {
            throw new ApiProblem(HttpStatus.BAD_GATEWAY, "shot_list_empty", "模型未返回可解析的分镜", true);
        }
        return new ShotListResult(shots, model);
    }

    /** 模型文本 → 镜头列表：截取首个 JSON 数组，逐元素容错读字段，visual 为空的丢弃。 */
    static List<ShotItem> parseShots(String text, ObjectMapper mapper) {
        if (text == null || text.isBlank()) return List.of();
        int start = text.indexOf('[');
        int end = text.lastIndexOf(']');
        if (start < 0 || end <= start) return List.of();
        JsonNode array;
        try {
            array = mapper.readTree(text.substring(start, end + 1));
        } catch (Exception exception) {
            return List.of();
        }
        if (!array.isArray()) return List.of();
        List<ShotItem> shots = new ArrayList<>();
        for (JsonNode item : array) {
            if (shots.size() >= MAX_SHOTS) break;
            if (!item.isObject()) continue;
            String visual = text(item, "visual");
            if (visual.isBlank()) continue;
            shots.add(new ShotItem(
                    shots.size() + 1,
                    blankFallback(text(item, "title"), "镜头 " + (shots.size() + 1)),
                    blankFallback(text(item, "shotSize"), "MS"),
                    blankFallback(text(item, "cameraMove"), "static"),
                    visual,
                    text(item, "dialogue"),
                    text(item, "sfx"),
                    number(item, "durationSeconds")));
        }
        return shots;
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isTextual() ? value.asText().trim() : "";
    }

    private static String blankFallback(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }

    private static Double number(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isNumber() ? value.asDouble() : null;
    }
}
