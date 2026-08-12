package io.github.lnyocly.zhiying.infrastructure.agent.llm;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "zhiying.studio.llm")
public class StudioLlmProperties {

    private final Provider minimax = new Provider();
    private final Provider glm = new Provider();
    private final Provider openai = new Provider();
    private String defaultProvider = "minimax";

    public Provider getMinimax() { return minimax; }
    public Provider getGlm() { return glm; }
    public Provider getOpenai() { return openai; }
    public String getDefaultProvider() { return defaultProvider; }
    public void setDefaultProvider(String defaultProvider) { this.defaultProvider = defaultProvider; }

    /**
     * Resolve by the catalog's {@code provider_id}. Routing must follow the catalog rather
     * than pattern-matching the model id, or a renamed model silently lands on the wrong key.
     * Returns null for a provider this build has no configuration slot for.
     */
    public Provider byId(String providerId) {
        if (providerId == null) return null;
        return switch (providerId.toLowerCase(java.util.Locale.ROOT)) {
            case "minimax" -> minimax;
            case "glm" -> glm;
            case "openai" -> openai;
            default -> null;
        };
    }

    public static class Provider {
        private String apiKey = "";
        private String baseUrl = "";
        private String models = "";

        public String getApiKey() { return apiKey; }
        public void setApiKey(String apiKey) { this.apiKey = apiKey; }
        public String getBaseUrl() { return baseUrl; }
        public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
        public String getModels() { return models; }
        public void setModels(String models) { this.models = models; }
    }
}
