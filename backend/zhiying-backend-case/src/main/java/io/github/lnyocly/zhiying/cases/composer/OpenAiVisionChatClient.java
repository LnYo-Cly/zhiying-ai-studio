package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import org.springframework.http.HttpStatus;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;

/**
 * 多模态视觉 OpenAI 兼容 chat 共用客户端（反推提示词与解析分镜共用）：
 * 共享单个 {@link HttpClient}、统一走 {@link ProviderResolver}（支持后台动态配置/禁用与 BYOK，
 * 仅 DB 无行时回落 env 引导凭据）、统一 presigned/内联素材解析与请求收发。
 */
final class OpenAiVisionChatClient {

    static final String DEFAULT_PROVIDER_ID = "agnes";

    private static final HttpClient SHARED_HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(20))
            .build();

    private OpenAiVisionChatClient() {
    }

    record Endpoint(String baseUrl, String apiKey) {
    }

    static Endpoint resolveEndpoint(
            ProviderResolver providerResolver,
            CurrentUserPort currentUser,
            String providerId,
            String fallbackBaseUrl,
            String fallbackApiKey,
            String unconfiguredCode,
            String unconfiguredMessage) {
        if (providerResolver != null && providerId != null && !providerId.isBlank()) {
            String userId = currentUser != null && currentUser.authenticated() ? currentUser.userId() : null;
            ProviderResolver.Lookup lookup = userId != null && !userId.isBlank()
                    ? providerResolver.lookup(providerId, userId)
                    : providerResolver.lookup(providerId);
            ProviderResolver.ResolvedProvider resolved = lookup.usableOrNull();
            if (resolved != null) {
                return new Endpoint(stripTrailingSlash(resolved.baseUrl()), resolved.apiKey());
            }
            if (!lookup.allowsEnvFallback()) {
                throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, unconfiguredCode, unconfiguredMessage, false);
            }
        }
        if (fallbackApiKey == null || fallbackApiKey.isBlank()
                || fallbackBaseUrl == null || fallbackBaseUrl.isBlank()) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, unconfiguredCode, unconfiguredMessage, false);
        }
        return new Endpoint(stripTrailingSlash(fallbackBaseUrl), fallbackApiKey);
    }

    static String resolveMediaUrl(
            StorageService storage,
            AssetRepository assets,
            CurrentUserPort currentUser,
            String storageUri,
            String publicUrl,
            String kind,
            String mediaErrorCode) {
        try {
            if (storageUri != null && !storageUri.isBlank()) {
                if (assets != null) {
                    String userId = currentUser != null && currentUser.authenticated() ? currentUser.userId() : null;
                    if (userId == null || userId.isBlank() || !assets.canReadStorageUri(userId, storageUri.trim())) {
                        throw new ApiProblem(HttpStatus.NOT_FOUND, "asset_not_found", "素材不存在或无权访问", false);
                    }
                }
                // 公网部署的 RustFS 有 presigned GET：直传 URL 省 base64 33% 膨胀（视频尤其）；
                // 本地/无公网实现返回 null → 回落内联 data URL
                String presigned = storage.presignGetUrl(storageUri, Duration.ofMinutes(15));
                if (presigned != null) {
                    return presigned;
                }
                return VisionMediaDataUri.dataUri(
                        storage.read(storageUri),
                        "video".equals(kind) ? "video/mp4" : "image/png");
            }
            if (isHttpUrl(publicUrl)) {
                return publicUrl.trim(); // 公网直链直接给模型拉取，后端不中转不内联
            }
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "缺少或无效的素材地址", false);
        } catch (ApiProblem problem) {
            throw problem;
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.UNPROCESSABLE_ENTITY, mediaErrorCode,
                    "素材读取失败: " + exception.getMessage(), false);
        }
    }

    private static boolean isHttpUrl(String raw) {
        if (raw == null || raw.isBlank()) {
            return false;
        }
        try {
            URI uri = URI.create(raw.trim());
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            return ("http".equals(scheme) || "https".equals(scheme))
                    && uri.getHost() != null && !uri.getHost().isBlank();
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    static String complete(
            ObjectMapper mapper,
            Endpoint endpoint,
            String model,
            String instruction,
            String mediaField,
            String mediaUrl,
            int maxTokens,
            Duration timeout,
            String upstreamCode,
            String failedCode,
            String failedPrefix) {
        try {
            ObjectNode body = mapper.createObjectNode();
            body.put("model", model);
            body.put("max_tokens", maxTokens);
            ArrayNode messages = body.putArray("messages");
            ObjectNode message = messages.addObject();
            message.put("role", "user");
            ArrayNode content = message.putArray("content");
            content.addObject().put("type", "text").put("text", instruction);
            ObjectNode media = content.addObject();
            media.put("type", mediaField);
            media.putObject(mediaField).put("url", mediaUrl);

            HttpRequest httpRequest = HttpRequest.newBuilder(URI.create(endpoint.baseUrl() + "/v1/chat/completions"))
                    .header("Authorization", "Bearer " + endpoint.apiKey())
                    .header("Content-Type", "application/json")
                    .timeout(timeout)
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> response = SHARED_HTTP.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                String snippet = response.body().substring(0, Math.min(200, response.body().length()));
                throw new ApiProblem(HttpStatus.BAD_GATEWAY, upstreamCode,
                        "上游返回 " + response.statusCode() + ": " + snippet, true);
            }
            JsonNode content0 = mapper.readTree(response.body()).path("choices").path(0).path("message").path("content");
            return content0.isTextual() ? content0.asText().trim() : "";
        } catch (ApiProblem problem) {
            throw problem;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new ApiProblem(HttpStatus.BAD_GATEWAY, failedCode, failedPrefix + ": 请求被中断", true);
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.BAD_GATEWAY, failedCode, failedPrefix + ": " + exception.getMessage(), true);
        }
    }

    private static String stripTrailingSlash(String url) {
        return url.replaceAll("/+$", "");
    }
}
