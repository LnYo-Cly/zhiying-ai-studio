package io.github.lnyocly.zhiying.domain.billing.adapter.port;

/** Read-only provider capability used by other bounded contexts. */
public interface ProviderResolver {

    ResolvedProvider resolve(String providerId);

    /**
     * User-aware variant: when {@code userId} has an enabled BYOK credential for the
     * resolved platform it overrides the channel key (and base_url when set).
     * Default ignores the user dimension so platform-only implementations keep compiling.
     */
    default ResolvedProvider resolve(String providerId, String userId) {
        return resolve(providerId);
    }

    /**
     * Distinguish missing vs disabled vs usable so callers can honor admin disable
     * without silently falling back to env credentials.
     */
    default Lookup lookup(String providerId) {
        ResolvedProvider resolved = resolve(providerId);
        return resolved == null ? Lookup.missing() : Lookup.ok(resolved);
    }

    /** User-aware lookup; default falls back to the platform-only lookup. */
    default Lookup lookup(String providerId, String userId) {
        return lookup(providerId);
    }

    /** All candidate providers for a model, ordered by priority then weight. For failover. */
    default java.util.List<ResolvedProvider> resolveAllFor(
            String modelId, String modality, String operation, String credentialPurpose) {
        ResolvedProvider single = resolveFor(modelId, modality, operation, credentialPurpose);
        return single == null ? java.util.List.of() : java.util.List.of(single);
    }

    /** User-aware variant of {@link #resolveAllFor}; default falls back to platform-only. */
    default java.util.List<ResolvedProvider> resolveAllFor(
            String userId, String modelId, String modality, String operation, String credentialPurpose) {
        return resolveAllFor(modelId, modality, operation, credentialPurpose);
    }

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

    /** User-aware variant of {@link #resolveFor}; default falls back to platform-only. */
    default ResolvedProvider resolveFor(
            String userId,
            String modelId,
            String modality,
            String operation,
            String credentialPurpose
    ) {
        return resolveFor(modelId, modality, operation, credentialPurpose);
    }

    enum Presence {
        /** No DB row — env bootstrap fallback is allowed. */
        MISSING,
        /** DB row exists and enabled=false — env fallback must not run. */
        DISABLED,
        /** DB row exists but credentials unusable — env fallback must not run. */
        UNUSABLE,
        /** DB row enabled with usable credentials. */
        OK
    }

    record Lookup(Presence presence, ResolvedProvider provider) {
        public static Lookup missing() {
            return new Lookup(Presence.MISSING, null);
        }

        public static Lookup disabled() {
            return new Lookup(Presence.DISABLED, null);
        }

        public static Lookup unusable() {
            return new Lookup(Presence.UNUSABLE, null);
        }

        public static Lookup ok(ResolvedProvider provider) {
            return new Lookup(Presence.OK, provider);
        }

        /** Env/yml fallback is only honest when admin has no row for this id. */
        public boolean allowsEnvFallback() {
            return presence == Presence.MISSING;
        }

        public ResolvedProvider usableOrNull() {
            return presence == Presence.OK && provider != null && provider.usable() ? provider : null;
        }
    }

    /**
     * owner: "platform" = 平台实例凭据；"user:<userId>" = BYOK 用户凭据叠加。
     * 供 provider_call_log 归属记账——写入日志的是调用链路上的真实凭据属主。
     */
    record ResolvedProvider(String id, String platformCode, String baseUrl, String apiKey,
                            String channelName, String owner) {
        public ResolvedProvider(String id, String baseUrl, String apiKey) {
            this(id, "openai", baseUrl, apiKey, id);
        }
        public ResolvedProvider(String id, String platformCode, String baseUrl, String apiKey) {
            this(id, platformCode, baseUrl, apiKey, id);
        }
        public ResolvedProvider(String id, String platformCode, String baseUrl, String apiKey,
                                String channelName) {
            this(id, platformCode, baseUrl, apiKey, channelName, "platform");
        }

        public boolean usable() {
            return baseUrl != null && !baseUrl.isBlank()
                    && apiKey != null && !apiKey.isBlank();
        }
    }
}
