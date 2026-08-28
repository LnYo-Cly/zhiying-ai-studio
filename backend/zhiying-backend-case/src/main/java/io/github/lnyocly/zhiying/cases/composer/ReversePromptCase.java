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
import java.util.Base64;
import java.util.Locale;

/**
 * 反推提示词（P-backlog）：媒体（图/视频）→ 多模态 LLM → AI 绘画提示词。
 * 走 unorouter 的 OpenAI 兼容 chat（vision/video_url）；模型免费档，key 走 env。
 * 素材必须内联（本地 RustFS 的 HMAC URL 外网不可达）→ base64 data URL。
 */
@Service
public class ReversePromptCase {

    private static final String INSTRUCTION =
            "你是 AI 绘画提示词专家。根据给定的画面（图片或视频），反推一段可直接用于 AI 绘画/视频生成的中文提示词："
                    + "包含主体与外观、动作、景别与构图、环境场景、光线氛围、画面风格；视频额外描述镜头运动。"
                    + "只输出提示词本身，不要任何解释，120 字以内。";

    private final ObjectMapper mapper;
    private final StorageService storage;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(20)).build();
    private final String baseUrl;
    private final String apiKey;
    private final String model;

    public ReversePromptCase(ObjectMapper mapper, StorageService storage,
                             @Value("${zhiying.unorouter.base-url:${ZY_UNOROUTER_BASE_URL:https://api.unorouter.com}}") String baseUrl,
                             @Value("${zhiying.unorouter.api-key:${ZY_UNOROUTER_API_KEY:}}") String apiKey,
                             @Value("${zhiying.unorouter.reverse-model:qwen-3.8-27b:free}") String model) {
        this.mapper = mapper;
        this.storage = storage;
        this.baseUrl = baseUrl.replaceAll("/$", "");
        this.apiKey = apiKey;
        this.model = model;
    }

    public record ReverseRequest(String storageUri, String url, String kind) {
    }

    public String reverse(ReverseRequest request) {
        if (apiKey == null || apiKey.isBlank()) {
            throw problem(HttpStatus.SERVICE_UNAVAILABLE, "reverse_prompt_unconfigured", "反推提示词渠道未配置", false);
        }
        String kind = request.kind() == null ? "image" : request.kind().toLowerCase(Locale.ROOT);
        String dataUrl;
        try {
            if (request.storageUri() != null && !request.storageUri().isBlank()) {
                byte[] bytes = storage.read(request.storageUri()).content();
                dataUrl = toDataUrl(bytes, kind);
            } else if (request.url() != null && request.url().startsWith("http")) {
                byte[] bytes = http.send(HttpRequest.newBuilder(URI.create(request.url())).GET().build(),
                        HttpResponse.BodyHandlers.ofByteArray()).body();
                dataUrl = toDataUrl(bytes, kind);
            } else {
                throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "缺少素材地址", false);
            }
        } catch (ApiProblem problem) {
            throw problem;
        } catch (Exception exception) {
            throw problem(HttpStatus.UNPROCESSABLE_ENTITY, "reverse_prompt_media", "素材读取失败: " + exception.getMessage(), false);
        }
        try {
            ObjectNode body = mapper.createObjectNode();
            body.put("model", model);
            body.put("max_tokens", 400);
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
                    .timeout(Duration.ofSeconds(120))
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> response = http.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                throw problem(HttpStatus.BAD_GATEWAY, "reverse_prompt_upstream",
                        "上游返回 " + response.statusCode() + ": " + response.body().substring(0, Math.min(200, response.body().length())), true);
            }
            JsonNode content0 = mapper.readTree(response.body()).path("choices").path(0).path("message").path("content");
            String text = content0.isTextual() ? content0.asText().trim() : "";
            if (text.isBlank()) {
                throw problem(HttpStatus.BAD_GATEWAY, "reverse_prompt_empty", "模型未返回描述", true);
            }
            return text;
        } catch (ApiProblem problem) {
            throw problem;
        } catch (Exception exception) {
            throw problem(HttpStatus.BAD_GATEWAY, "reverse_prompt_failed", "反推失败: " + exception.getMessage(), true);
        }
    }

    private String toDataUrl(byte[] bytes, String kind) {
        String mime = "video".equals(kind) ? "video/mp4" : "image/jpeg";
        return "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    private ApiProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new ApiProblem(status, code, message, retryable);
    }
}
