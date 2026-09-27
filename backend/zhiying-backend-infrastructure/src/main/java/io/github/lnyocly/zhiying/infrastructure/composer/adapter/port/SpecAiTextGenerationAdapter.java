package io.github.lnyocly.zhiying.infrastructure.composer.adapter.port;

import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.ChatCompletion;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.ChatCompletionResponse;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.ChatMessage;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.Choice;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.Content;
import io.github.lnyocly.ai4j.platform.openai.usage.Usage;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.ai4j.service.IChatService;
import io.github.lnyocly.ai4j.service.PlatformType;
import io.github.lnyocly.ai4j.service.factory.AiService;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import okhttp3.OkHttpClient;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.InterruptedIOException;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@Component("specAiTextGenerationPort")
public class SpecAiTextGenerationAdapter implements TextGenerationPort {
    private final IChatService chatService;
    private final ProviderResolver providerResolver;
    private final String providerId;
    private final String fallbackBaseUrl;
    private final String fallbackApiKey;
    private final String defaultModel;
    private final boolean bootstrapFallbackEnabled;

    @Autowired
    public SpecAiTextGenerationAdapter(
            ProviderResolver providerResolver,
            @Value("${SPEC_AI_PROVIDER_ID:openai}") String providerId,
            @Value("${SPEC_AI_BASE_URL:}") String baseUrl,
            @Value("${SPEC_AI_API_KEY:}") String apiKey,
            @Value("${SPEC_AI_TEXT_MODEL:agnes-2.5-flash}") String defaultModel,
            @Value("${SPEC_AI_TIMEOUT_SECONDS:45}") long timeoutSeconds,
            @Value("${SPEC_AI_BOOTSTRAP_FALLBACK:false}") boolean bootstrapFallbackEnabled
    ) {
        this(openAiChatService(timeoutSeconds), providerResolver, providerId, baseUrl, apiKey, defaultModel,
                bootstrapFallbackEnabled);
    }

    SpecAiTextGenerationAdapter(
            IChatService chatService,
            ProviderResolver providerResolver,
            String providerId,
            String baseUrl,
            String apiKey,
            String defaultModel
    ) {
        this(chatService, providerResolver, providerId, baseUrl, apiKey, defaultModel, false);
    }

    SpecAiTextGenerationAdapter(
            IChatService chatService,
            ProviderResolver providerResolver,
            String providerId,
            String baseUrl,
            String apiKey,
            String defaultModel,
            boolean bootstrapFallbackEnabled
    ) {
        this.chatService = chatService;
        this.providerResolver = providerResolver;
        this.providerId = trim(providerId).isEmpty() ? "openai" : trim(providerId);
        this.fallbackBaseUrl = trim(baseUrl);
        this.fallbackApiKey = trim(apiKey);
        this.defaultModel = trim(defaultModel).isEmpty() ? "agnes-2.5-flash" : trim(defaultModel);
        this.bootstrapFallbackEnabled = bootstrapFallbackEnabled;
    }

    static IChatService openAiChatService(long timeoutSeconds) {
        OpenAiConfig openAi = new OpenAiConfig();

        long timeout = Math.max(1, timeoutSeconds);
        Configuration configuration = new Configuration();
        configuration.setOpenAiConfig(openAi);
        configuration.setOkHttpClient(new OkHttpClient.Builder()
                .connectTimeout(Math.min(timeout, 30), TimeUnit.SECONDS)
                .readTimeout(timeout, TimeUnit.SECONDS)
                .writeTimeout(timeout, TimeUnit.SECONDS)
                .callTimeout(timeout, TimeUnit.SECONDS)
                .addInterceptor(chain -> {
                    var response = chain.proceed(chain.request());
                    if (response.isSuccessful()) return response;
                    int status = response.code();
                    response.close();
                    throw new ProviderHttpException(status);
                })
                .build());
        return new AiService(configuration).getChatService(PlatformType.OPENAI);
    }

    @Override
    public boolean isConfigured() {
        return isConfigured(defaultModel, "generate");
    }

    @Override
    public boolean isConfigured(String modelId, String operation) {
        try {
            return resolveProvider(null, blankTo(modelId, defaultModel), blankTo(operation, "generate")) != null;
        } catch (IllegalStateException deadRoute) {
            return false;
        }
    }

    @Override
    public String defaultModelId() {
        return defaultModel;
    }

    @Override
    public ChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history) throws Exception {
        return chat(userId, modelId, userText, history, "generate");
    }

    @Override
    public ChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history,
                           String operation) throws Exception {
        String selectedModel = blankTo(modelId, defaultModel);
        ProviderCredentials credentials = resolveProvider(userId, selectedModel, operation);
        if (credentials == null) {
            throw new ProviderException("model_unavailable", "所选文本模型没有可用的数据库路由。", false);
        }
        ChatCompletion completion = ChatCompletion.builder()
                .model(selectedModel)
                .messages(messages(history, userText))
                .stream(false)
                .build();

        try {
            ChatCompletionResponse response = chatService.chatCompletion(
                    credentials.baseUrl(), credentials.apiKey(), completion);
            if (response == null) {
                throw new ProviderException("provider_error", "文本服务请求失败。", true);
            }
            String text = extractText(response);
            if (text.isBlank()) {
                throw new ProviderException("provider_empty_response", "文本服务返回了空结果。", true);
            }
            Usage usage = response.getUsage();
            return new ChatResult(text, credentials.providerId(), selectedModel, "openai_chat_completions",
                    usage == null ? null : tokenCount(usage.getPromptTokens()),
                    usage == null ? null : tokenCount(usage.getCompletionTokens()), true);
        } catch (ProviderException exception) {
            throw exception;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new ProviderException("provider_error", "文本服务调用被中断。", true);
        } catch (Exception exception) {
            Integer status = httpStatus(exception);
            if (status != null) throw mapHttpError(status);
            if (isTimeout(exception)) {
                throw new ProviderException("provider_timeout", "文本服务响应超时。", true);
            }
            if (exception instanceof IndexOutOfBoundsException) {
                throw new ProviderException("provider_empty_response", "文本服务返回了空结果。", true);
            }
            throw new ProviderException("provider_error", "文本服务暂时不可用。", true);
        }
    }

    private ProviderCredentials resolveProvider() {
        return resolveProvider(null, defaultModel, "generate");
    }

    private ProviderCredentials resolveProvider(String userId, String modelId, String operation) {
        if (providerResolver != null) {
            ProviderResolver.ResolvedProvider routed = providerResolver.resolveFor(userId, modelId, "text",
                    operation == null || operation.isBlank() ? "generate" : operation, "text");
            if (routed != null && routed.usable() && "openai".equalsIgnoreCase(routed.platformCode())) {
                return new ProviderCredentials(routed.id(), normalizeBaseUrl(routed.baseUrl()), routed.apiKey());
            }
            // Instance disable must kill env bootstrap for the configured provider id.
            ProviderResolver.Lookup lookup = providerResolver.lookup(providerId, userId);
            if (!lookup.allowsEnvFallback()) {
                return null;
            }
        }
        if (bootstrapFallbackEnabled && !fallbackBaseUrl.isBlank() && !fallbackApiKey.isBlank()) {
            return new ProviderCredentials(providerId, normalizeBaseUrl(fallbackBaseUrl), fallbackApiKey);
        }
        return null;
    }

    private static ProviderException mapHttpError(int status) {
        if (status == 408 || status == 504) {
            return new ProviderException("provider_timeout", "文本服务响应超时。", true);
        }
        if (status == 429) {
            return new ProviderException("provider_rate_limited", "文本服务请求过于频繁。", true);
        }
        if (status == 401 || status == 403 || status == 404) {
            return new ProviderException("model_unavailable", "文本模型当前不可用。", false);
        }
        return new ProviderException("provider_error", "文本服务请求失败。", status >= 500);
    }

    private static List<ChatMessage> messages(List<Map<String, String>> history, String userText) {
        List<ChatMessage> messages = new ArrayList<>();
        if (history != null) {
            for (Map<String, String> item : history) {
                String content = item == null ? "" : trim(item.get("content"));
                if (!content.isEmpty()) {
                    messages.add(new ChatMessage(safeRole(item.get("role")), content));
                }
            }
        }
        messages.add(ChatMessage.withUser(userText == null ? "" : userText));
        return List.copyOf(messages);
    }

    private static String extractText(ChatCompletionResponse response) {
        List<Choice> choices = response.getChoices();
        if (choices == null || choices.isEmpty() || choices.get(0) == null
                || choices.get(0).getMessage() == null) {
            return "";
        }
        Content content = choices.get(0).getMessage().getContent();
        if (content == null) return "";
        if (content.getText() != null) return content.getText().trim();
        if (content.getMultiModals() == null) return "";
        StringBuilder text = new StringBuilder();
        content.getMultiModals().forEach(part -> {
            if (part != null && part.getText() != null && !part.getText().isBlank()) {
                text.append(part.getText());
            }
        });
        return text.toString().trim();
    }

    private static boolean isTimeout(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof SocketTimeoutException || cause instanceof InterruptedIOException) return true;
        }
        return false;
    }

    private static Integer httpStatus(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof ProviderHttpException providerError) return providerError.status;
        }
        return null;
    }

    private static int tokenCount(long value) {
        return (int) Math.min(Integer.MAX_VALUE, Math.max(0, value));
    }

    private static String safeRole(String role) {
        return switch (trim(role)) {
            case "system", "assistant", "user" -> trim(role);
            default -> "user";
        };
    }

    private static String blankTo(String value, String fallback) {
        return trim(value).isEmpty() ? fallback : trim(value);
    }

    private static String trim(String value) {
        return value == null ? "" : value.trim();
    }

    private static String normalizeBaseUrl(String configuredBaseUrl) {
        String base = trim(configuredBaseUrl).replaceAll("/+$", "");
        if (base.endsWith("/v1/chat/completions")) {
            base = base.substring(0, base.length() - "/v1/chat/completions".length());
        } else if (base.endsWith("/chat/completions")) {
            base = base.substring(0, base.length() - "/chat/completions".length());
        } else if (base.endsWith("/v1")) {
            base = base.substring(0, base.length() - "/v1".length());
        }
        return base.isEmpty() ? "" : base + "/";
    }

    private record ProviderCredentials(String providerId, String baseUrl, String apiKey) {
    }

    static final class ProviderHttpException extends RuntimeException {
        private final int status;

        ProviderHttpException(int status) {
            super("provider HTTP " + status);
            this.status = status;
        }
    }
}
