package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;

/**
 * 「解析→分镜」（G11）：媒体（图/视频）→ 多模态 LLM → 结构化镜头列表。
 * 通道与反推提示词同（unorouter OpenAI 兼容 chat，video_url/image_url）；
 * 素材同样支持 storage_uri → presigned/内联、公网 URL 透传。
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
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20)).build();
    private final String baseUrl;
    private final String apiKey;
    private final String model;

    public ShotListParseCaseImpl(ObjectMapper mapper, StorageService storage,
                                 @Value("${zhiying.unorouter.base-url:${ZY_UNOROUTER_BASE_URL:https://api.unorouter.com}}") String baseUrl,
                                 @Value("${zhiying.unorouter.api-key:${ZY_UNOROUTER_API_KEY:}}") String apiKey,
                                 @Value("${zhiying.unorouter.shotlist-model:qwen-3.8-27b:free}") String model) {
        this.mapper = mapper;
        this.storage = storage;
        this.baseUrl = baseUrl.replaceAll("/$", "");
        this.apiKey = apiKey;
        this.model = model;
    }

    @Override
    public ShotListResult parse(ShotListRequest request) {
        if (apiKey == null || apiKey.isBlank()) {
            throw problem(HttpStatus.SERVICE_UNAVAILABLE, "shot_list_unconfigured", "解析分镜渠道未配置", false);
        }
        String kind = request.kind() == null ? "video" : request.kind().toLowerCase(Locale.ROOT);
        String dataUrl;
        try {
            if (request.storageUri() != null && !request.storageUri().isBlank()) {
                String presigned = storage.presignGetUrl(request.storageUri(), Duration.ofMinutes(15));
                if (presigned != null) {
                    dataUrl = presigned;
                } else {
                    byte[] bytes = storage.read(request.storageUri()).content();
                    dataUrl = toDataUrl(bytes, kind);
                }
            } else if (request.url() != null && request.url().startsWith("http")) {
                dataUrl = request.url();
            } else {
                throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "缺少素材地址", false);
            }
        } catch (ApiProblem problem) {
            throw problem;
        } catch (Exception exception) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "shot_list_media", "素材读取失败: " + exception.getMessage(), false);
        }
        try {
            ObjectNode body = mapper.createObjectNode();
            body.put("model", model);
            body.put("max_tokens", 2400);
            ArrayNode messages = body.putArray("messages");
            ObjectNode message = messages.addObject();
            message.put("role", "user");
            ArrayNode content = message.putArray("content");
            content.addObject().put("type", "text").put("text", INSTRUCTION);
            String field = "video".equals(kind) ? "video_url" : "image_url";
            ObjectNode media = content.addObject();
            media.put("type", field);
            media.putObject(field).put("url", dataUrl);
            HttpRequest httpRequest = HttpRequest.newBuilder(URI.create(baseUrl + "/v1/chat/completions"))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(180))
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> response = http.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                throw problem(HttpStatus.BAD_GATEWAY, "shot_list_upstream",
                        "上游返回 " + response.statusCode() + ": " + response.body().substring(0, Math.min(200, response.body().length())), true);
            }
            JsonNode content0 = mapper.readTree(response.body()).path("choices").path(0).path("message").path("content");
            String text = content0.isTextual() ? content0.asText().trim() : "";
            List<ShotItem> shots = parseShots(text, mapper);
            if (shots.isEmpty()) {
                throw problem(HttpStatus.BAD_GATEWAY, "shot_list_empty", "模型未返回可解析的分镜", true);
            }
            return new ShotListResult(shots, model);
        } catch (ApiProblem problem) {
            throw problem;
        } catch (Exception exception) {
            throw problem(HttpStatus.BAD_GATEWAY, "shot_list_failed", "解析分镜失败: " + exception.getMessage(), true);
        }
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

    private String toDataUrl(byte[] bytes, String kind) {
        String mime = "video".equals(kind) ? "video/mp4" : "image/jpeg";
        return "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    private ApiProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new ApiProblem(status, code, message, retryable);
    }
}
