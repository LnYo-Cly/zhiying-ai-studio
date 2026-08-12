package io.github.lnyocly.zhiying.domain.billing.adapter.port;

/** Read-only provider capability used by other bounded contexts. */
public interface ProviderResolver {

    ResolvedProvider resolve(String providerId);

    default ResolvedProvider resolveFor(String modelId, String modality, String operation) {
        return resolveFor(modelId, modality, operation, modality);
    }

    default ResolvedProvider resolveFor(
            String modelId,
            String modality,
            String operation,
            String credentialPurpose
    ) {
        return null;
    }

    record ResolvedProvider(String id, String platformCode, String baseUrl, String apiKey) {
        public ResolvedProvider(String id, String baseUrl, String apiKey) {
            this(id, "openai", baseUrl, apiKey);
        }

        public boolean usable() {
            return baseUrl != null && !baseUrl.isBlank()
                    && apiKey != null && !apiKey.isBlank();
        }
    }
}
