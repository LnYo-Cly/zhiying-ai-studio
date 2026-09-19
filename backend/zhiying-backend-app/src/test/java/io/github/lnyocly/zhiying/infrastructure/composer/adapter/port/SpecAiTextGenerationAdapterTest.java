package io.github.lnyocly.zhiying.infrastructure.composer.adapter.port;

import io.github.lnyocly.ai4j.listener.SseListener;
import io.github.lnyocly.ai4j.platform.openai.chat.OpenAiChatService;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.ChatCompletion;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.ChatCompletionResponse;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.ChatMessage;
import io.github.lnyocly.ai4j.platform.openai.chat.entity.Choice;
import io.github.lnyocly.ai4j.platform.openai.usage.Usage;
import io.github.lnyocly.ai4j.service.IChatService;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import org.junit.jupiter.api.Test;

import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SpecAiTextGenerationAdapterTest {
    @Test
    void selectsAi4jOpenAiPlatform() {
        assertTrue(SpecAiTextGenerationAdapter.openAiChatService(
                5) instanceof OpenAiChatService);
    }

    @Test
    void buildsNonStreamingAi4jChatCompletionAndMapsMarkdown() throws Exception {
        StubChatService service = new StubChatService(response("# 标题\n\n- 一项", 4, 6));
        SpecAiTextGenerationAdapter adapter = adapter(service);

        TextGenerationPort.ChatResult result = adapter.chat(null, null, "写作",
                List.of(Map.of("role", "system", "content", "只输出 Markdown")));

        assertEquals("# 标题\n\n- 一项", result.text());
        assertEquals("openai", result.providerId());
        assertEquals("openai_chat_completions", result.protocol());
        assertEquals(4, result.inputTokens());
        assertEquals(6, result.outputTokens());
        assertEquals("gpt-5.6-sol", service.request.getModel());
        assertEquals("https://db.example/", service.baseUrl);
        assertEquals("db-secret", service.apiKey);
        assertFalse(service.request.getStream());
        assertEquals(List.of("system", "user"),
                service.request.getMessages().stream().map(ChatMessage::getRole).toList());
        assertEquals("写作", service.request.getMessages().get(1).getContent().getText());
    }

    @Test
    void mapsEmptyChoicesToStableProviderError() {
        ChatCompletionResponse response = new ChatCompletionResponse();
        response.setChoices(List.of());

        TextGenerationPort.ProviderException exception = assertThrows(TextGenerationPort.ProviderException.class,
                () -> adapter(new StubChatService(response)).chat(null, null, "写作", List.of()));

        assertEquals("provider_empty_response", exception.code());
    }

    @Test
    void mapsAi4jTimeoutToStableProviderError() {
        StubChatService service = new StubChatService(null);
        service.failure = new SocketTimeoutException("timeout");

        TextGenerationPort.ProviderException exception = assertThrows(TextGenerationPort.ProviderException.class,
                () -> adapter(service).chat(null, null, "写作", List.of()));

        assertEquals("provider_timeout", exception.code());
        assertTrue(exception.retryable());
    }

    @Test
    void mapsAi4jOpenAiRateLimitToStableProviderError() {
        StubChatService service = new StubChatService(null);
        service.failure = new SpecAiTextGenerationAdapter.ProviderHttpException(429);

        TextGenerationPort.ProviderException exception = assertThrows(TextGenerationPort.ProviderException.class,
                () -> adapter(service).chat(null, null, "写作", List.of()));

        assertEquals("provider_rate_limited", exception.code());
        assertTrue(exception.retryable());
    }

    private static SpecAiTextGenerationAdapter adapter(IChatService service) {
        return new SpecAiTextGenerationAdapter(service, providerResolver(), "openai",
                "https://fallback.example/", "fallback-secret", "gpt-5.6-sol");
    }

    private static ProviderResolver providerResolver() {
        return new ProviderResolver() {
            @Override
            public ResolvedProvider resolve(String providerId) {
                return null;
            }

            @Override
            public ResolvedProvider resolveFor(String modelId, String modality, String operation,
                                               String credentialPurpose) {
                return "gpt-5.6-sol".equals(modelId) && "text".equals(modality)
                        ? new ResolvedProvider("openai", "https://db.example/", "db-secret")
                        : null;
            }
        };
    }

    private static ChatCompletionResponse response(String text, long inputTokens, long outputTokens) {
        Choice choice = new Choice();
        choice.setMessage(ChatMessage.withAssistant(text));
        ChatCompletionResponse response = new ChatCompletionResponse();
        response.setChoices(List.of(choice));
        response.setUsage(new Usage(inputTokens, outputTokens, inputTokens + outputTokens));
        return response;
    }

    private static final class StubChatService implements IChatService {
        private final ChatCompletionResponse response;
        private ChatCompletion request;
        private String baseUrl;
        private String apiKey;
        private Exception failure;

        private StubChatService(ChatCompletionResponse response) {
            this.response = response;
        }

        @Override
        public ChatCompletionResponse chatCompletion(String baseUrl, String apiKey, ChatCompletion completion)
                throws Exception {
            this.baseUrl = baseUrl;
            this.apiKey = apiKey;
            return chatCompletion(completion);
        }

        @Override
        public ChatCompletionResponse chatCompletion(ChatCompletion completion) throws Exception {
            request = completion;
            if (failure != null) throw failure;
            return response;
        }

        @Override
        public void chatCompletionStream(String baseUrl, String apiKey, ChatCompletion completion,
                                         SseListener listener) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void chatCompletionStream(ChatCompletion completion, SseListener listener) {
            throw new UnsupportedOperationException();
        }
    }
}
