package io.github.lnyocly.zhiying.infrastructure.agent.llm;

import io.github.lnyocly.ai4j.config.AnthropicConfig;
import io.github.lnyocly.ai4j.platform.anthropic.chat.AnthropicMessagesService;
import io.github.lnyocly.ai4j.platform.anthropic.chat.entity.AnthropicChatCompletion;
import io.github.lnyocly.ai4j.platform.anthropic.chat.entity.AnthropicChatCompletionResponse;
import io.github.lnyocly.ai4j.platform.anthropic.chat.entity.AnthropicContentBlock;
import io.github.lnyocly.ai4j.platform.anthropic.chat.entity.AnthropicMessage;
import io.github.lnyocly.ai4j.service.Configuration;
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

    public AnthropicMessagesDialTone(StudioLlmProperties properties) {
        this.properties = properties;
        Configuration configuration = new Configuration();
        AnthropicConfig anthropicConfig = new AnthropicConfig();
        // Defaults only; real host/key passed per call.
        anthropicConfig.setApiHost("https://api.anthropic.com/");
        anthropicConfig.setApiKey("");
        configuration.setAnthropicConfig(anthropicConfig);
        this.messagesService = new AnthropicMessagesService(configuration);
    }

    public LlmChatResult chat(String modelId, String userText, List<Map<String, String>> history) throws Exception {
        ProviderEndpoint endpoint = resolve(modelId);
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

    private ProviderEndpoint resolve(String modelId) {
        String id = modelId == null ? "" : modelId.toLowerCase(Locale.ROOT);
        StudioLlmProperties.Provider minimax = properties.getMinimax();
        StudioLlmProperties.Provider glm = properties.getGlm();

        if (id.startsWith("glm") || id.contains("glm")) {
            requireKey(glm.getApiKey(), "glm");
            return new ProviderEndpoint("glm", normalizeHost(glm.getBaseUrl()), glm.getApiKey());
        }
        // default minimax family
        requireKey(minimax.getApiKey(), "minimax");
        return new ProviderEndpoint("minimax", normalizeHost(minimax.getBaseUrl()), minimax.getApiKey());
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
