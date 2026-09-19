package io.github.lnyocly.zhiying.domain.story.adapter.port;

import java.util.List;
import java.util.Map;

public interface TextGenerationPort {
    /** {@code userId} is the credential owner used for BYOK provider resolution. */
    ChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history) throws Exception;

    default ChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history,
                            String operation) throws Exception {
        return chat(userId, modelId, userText, history);
    }

    default boolean isConfigured() {
        return true;
    }

    default boolean isConfigured(String modelId, String operation) {
        return isConfigured();
    }

    default String defaultModelId() {
        return null;
    }

    class ProviderException extends Exception {
        private final String code;
        private final boolean retryable;

        public ProviderException(String code, String message, boolean retryable) {
            super(message);
            this.code = code;
            this.retryable = retryable;
        }

        public String code() {
            return code;
        }

        public boolean retryable() {
            return retryable;
        }
    }

    record ChatResult(
            String text,
            String providerId,
            String modelId,
            String protocol,
            Integer inputTokens,
            Integer outputTokens,
            boolean live
    ) {
    }
}
