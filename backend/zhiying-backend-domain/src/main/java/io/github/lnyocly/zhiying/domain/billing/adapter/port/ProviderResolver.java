package io.github.lnyocly.zhiying.domain.billing.adapter.port;

/** Read-only provider capability used by other bounded contexts. */
public interface ProviderResolver {

    ResolvedProvider resolve(String providerId);

    record ResolvedProvider(String id, String baseUrl, String apiKey) {
        public boolean usable() {
            return baseUrl != null && !baseUrl.isBlank()
                    && apiKey != null && !apiKey.isBlank();
        }
    }
}
