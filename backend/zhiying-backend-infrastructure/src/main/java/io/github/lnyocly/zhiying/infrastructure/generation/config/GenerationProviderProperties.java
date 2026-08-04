package io.github.lnyocly.zhiying.infrastructure.generation.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Provider wiring for generation adapters, keyed by the canonical adapter model
 * ("seedance", "kling") rather than by vendor. The core stays model-neutral: swapping the
 * vendor behind "seedance" is configuration, not code.
 */
@ConfigurationProperties(prefix = "zhiying.generation")
public class GenerationProviderProperties {

    private final Poll poll = new Poll();
    private Map<String, Provider> providers = new LinkedHashMap<>();

    public Poll getPoll() { return poll; }
    public Map<String, Provider> getProviders() { return providers; }
    public void setProviders(Map<String, Provider> providers) { this.providers = providers; }

    public Provider provider(String adapterModel) {
        return adapterModel == null ? null : providers.get(adapterModel.toLowerCase(java.util.Locale.ROOT));
    }

    public static class Poll {
        private boolean enabled = false;
        private int batchSize = 10;
        /** Give up on a task that never reaches a terminal state, so it cannot poll forever. */
        private int maxAgeMinutes = 30;

        public boolean isEnabled() { return enabled; }
        public void setEnabled(boolean enabled) { this.enabled = enabled; }
        public int getBatchSize() { return batchSize; }
        public void setBatchSize(int batchSize) { this.batchSize = batchSize; }
        public int getMaxAgeMinutes() { return maxAgeMinutes; }
        public void setMaxAgeMinutes(int maxAgeMinutes) { this.maxAgeMinutes = maxAgeMinutes; }
    }

    public static class Provider {
        private String baseUrl = "";
        private String apiKey = "";
        /** Vendor-side model id, e.g. doubao-seedance-1-0-pro-fast_4s_480p. */
        private String model = "";

        public String getBaseUrl() { return baseUrl; }
        public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
        public String getApiKey() { return apiKey; }
        public void setApiKey(String apiKey) { this.apiKey = apiKey; }
        public String getModel() { return model; }
        public void setModel(String model) { this.model = model; }

        public boolean usable() {
            return !baseUrl.isBlank() && !apiKey.isBlank() && !model.isBlank();
        }
    }
}
