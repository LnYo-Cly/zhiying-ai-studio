package io.github.lnyocly.zhiying.domain.billing.adapter.port;

/** Connectivity probe for user BYOK credentials; results stay honest per protocol. */
public interface ProviderConnectivityProbe {

    /**
     * Probe {@code baseUrl} with {@code apiKey} under the platform {@code protocol}.
     * Protocols without a defined probe return {@link Status#UNSUPPORTED} instead of
     * a fabricated success.
     */
    ProbeResult probe(String protocol, String baseUrl, String apiKey);

    record ProbeResult(Status status, String message, long latencyMs) {
        public enum Status { OK, INVALID_KEY, UNREACHABLE, UNSUPPORTED, ERROR }
    }
}
