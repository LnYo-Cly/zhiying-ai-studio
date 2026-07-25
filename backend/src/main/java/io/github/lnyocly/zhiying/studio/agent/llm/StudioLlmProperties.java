package io.github.lnyocly.zhiying.studio.agent.llm;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "zhiying.studio.llm")
public class StudioLlmProperties {

    private final Provider minimax = new Provider();
    private final Provider glm = new Provider();
    private String defaultProvider = "minimax";

    public Provider getMinimax() { return minimax; }
    public Provider getGlm() { return glm; }
    public String getDefaultProvider() { return defaultProvider; }
    public void setDefaultProvider(String defaultProvider) { this.defaultProvider = defaultProvider; }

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
