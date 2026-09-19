package io.github.lnyocly.zhiying.infrastructure.agent.llm;

import io.github.lnyocly.ai4j.config.AnthropicConfig;
import io.github.lnyocly.ai4j.platform.anthropic.chat.AnthropicMessagesService;
import io.github.lnyocly.ai4j.platform.anthropic.chat.entity.AnthropicChatCompletion;
import io.github.lnyocly.ai4j.platform.anthropic.chat.entity.AnthropicChatCompletionResponse;
import io.github.lnyocly.ai4j.platform.anthropic.chat.entity.AnthropicContentBlock;
import io.github.lnyocly.ai4j.platform.anthropic.chat.entity.AnthropicMessage;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Dial-tone chat via ai4j Anthropic Messages API.
 * Supports per-call baseUrl/apiKey so Minimax + GLM coding-plan endpoints can share one adapter.
 */
@Component
public class AnthropicMessagesDialTone {

    private final StudioLlmProperties properties;
    private final AnthropicMessagesService messagesService;
    private final ProviderResolver providerResolver;

    public AnthropicMessagesDialTone(StudioLlmProperties properties) {
        this(properties, null);
    }

    @Autowired
    public AnthropicMessagesDialTone(StudioLlmProperties properties, ProviderResolver providerResolver) {
        this.properties = properties;
        this.providerResolver = providerResolver;
        Configuration configuration = new Configuration();
        AnthropicConfig anthropicConfig = new AnthropicConfig();
        // Defaults only; real host/key passed per call.
        anthropicConfig.setApiHost("https://api.anthropic.com/");
        anthropicConfig.setApiKey("");
        configuration.setAnthropicConfig(anthropicConfig);
        this.messagesService = new AnthropicMessagesService(configuration);
    }

    public LlmChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history) throws Exception {
        ProviderEndpoint endpoint = resolve(modelId, userId);
        AnthropicChatCompletion request = new AnthropicChatCompletion();
        request.setModel(modelId);
        request.setMaxTokens(1024);
        request.setSystem("你是知影创作工作台的助手。回答简洁、可执行，优先服务短剧/分镜/资产一致性。");

        List<AnthropicMessage> messages = new ArrayList<>();
        if (history != null) {
            for (Map<String, String> turn : history) {
                String role = turn.getOrDefault("role", "user");
                String content = turn.getOrDefault("content", "");
                if (!content.isBlank()) {
                    messages.add(new AnthropicMessage(role, content));
                }
            }
        }
        messages.add(new AnthropicMessage("user", userText));
        request.setMessages(messages);

        AnthropicChatCompletionResponse response = messagesService.messages(
                endpoint.baseUrl(),
                endpoint.apiKey(),
                request
        );
        String text = extractText(response);
        Integer inTok = response.getUsage() != null ? Math.toIntExact(response.getUsage().getInputTokens()) : null;
        Integer outTok = response.getUsage() != null ? Math.toIntExact(response.getUsage().getOutputTokens()) : null;
        return new LlmChatResult(text, endpoint.providerId(), modelId, "anthropic_messages", inTok, outTok, true);
    }

    private ProviderEndpoint resolve(String modelId, String userId) {
        String id = modelId == null ? "" : modelId.toLowerCase(Locale.ROOT);
        boolean glmFamily = id.startsWith("glm") || id.contains("glm");
        String providerId = glmFamily ? "glm" : "minimax";
        // DB 配置的提供商（含密钥）优先——与网关同源；dialtone 只读 yml 会在纯 DB 配置下缺密钥。
        if (providerResolver != null) {
            ProviderResolver.Lookup lookup = providerResolver.lookup(providerId, userId);
            ProviderResolver.ResolvedProvider db = lookup.usableOrNull();
            if (db != null) {
                return new ProviderEndpoint(providerId, normalizeHost(db.baseUrl()), db.apiKey());
            }
            if (!lookup.allowsEnvFallback()) {
                throw new IllegalStateException("missing API key for provider: " + providerId);
            }
        }
        StudioLlmProperties.Provider yml = glmFamily ? properties.getGlm() : properties.getMinimax();
        requireKey(yml.getApiKey(), providerId);
        return new ProviderEndpoint(providerId, normalizeHost(yml.getBaseUrl()), yml.getApiKey());
    }

    private static void requireKey(String key, String name) {
        if (key == null || key.isBlank()) {
            throw new IllegalStateException("missing API key for provider: " + name);
        }
    }

    private static String normalizeHost(String baseUrl) {
        if (baseUrl == null || baseUrl.isBlank()) {
            return "https://api.anthropic.com/";
        }
        return baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
    }

    private static String extractText(AnthropicChatCompletionResponse response) {
        if (response == null || response.getContent() == null || response.getContent().isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (AnthropicContentBlock block : response.getContent()) {
            if (block == null) continue;
            if ("text".equals(block.getType()) && block.getText() != null) {
                if (sb.length() > 0) sb.append('\n');
                sb.append(block.getText());
            }
        }
        return sb.toString();
    }

    private record ProviderEndpoint(String providerId, String baseUrl, String apiKey) {
    }
}
