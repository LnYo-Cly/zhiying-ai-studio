package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.EntitlementsResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.ProviderCredentialTestResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SaveUserProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.TestProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderConnectivityProbe;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.PlatformRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.EntitlementFlag;
import io.github.lnyocly.zhiying.domain.billing.model.Platform;
import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;
import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** BYOK 凭据连通性测试：密钥/baseUrl 解析优先级 + 协议探测委派。 */
class UserProviderCredentialCaseImplTest {

    private static final Platform PLATFORM =
            new Platform("chatfire", "Chatfire", "openai_chat_completions", true);

    private final FakeCredentials credentials = new FakeCredentials();
    private final FakeProbe probe = new FakeProbe();
    private final FakeEntitlements entitlements = new FakeEntitlements();
    private final UserProviderCredentialCaseImpl impl = new UserProviderCredentialCaseImpl(
            credentials, new FakePlatforms(PLATFORM), new FakeProviders(),
            new IdentityCipher(), probe, () -> "user-1", entitlements);

    @Test
    void writeEndpointsDeniedWhenByokFlagOff() {
        entitlements.allowed = false;

        ApiProblem problem = assertThrows(ApiProblem.class, () -> impl.save(
                new SaveUserProviderCredentialRequestDTO("chatfire", "sk-x", null, true)));
        assertEquals(IEntitlementCase.ENTITLEMENT_DENIED, problem.code());
        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals(IEntitlementCase.ENTITLEMENT_DENIED, assertThrows(ApiProblem.class,
                () -> impl.test("chatfire", new TestProviderCredentialRequestDTO("sk-x", null))).code());
        assertEquals(IEntitlementCase.ENTITLEMENT_DENIED, assertThrows(ApiProblem.class,
                () -> impl.delete("chatfire")).code());
    }

    @Test
    void testRequiresKeyWhenNothingStored() {
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> impl.test("chatfire", new TestProviderCredentialRequestDTO(null, null)));
        assertEquals("credential_not_configured", problem.code());
    }

    @Test
    void testUsesRequestKeyAndDefaultInstanceBaseUrl() {
        ProviderCredentialTestResponseDTO response = impl.test("chatfire",
                new TestProviderCredentialRequestDTO("sk-live", null));

        assertEquals("ok", response.status());
        assertEquals("openai_chat_completions", probe.lastProtocol);
        assertEquals("sk-live", probe.lastApiKey);
        assertEquals("https://api.chatfire.example", probe.lastBaseUrl);
    }

    @Test
    void testPrefersStoredCredentialSecretAndBaseUrl() {
        credentials.stored = new UserProviderCredential("uc_1", "user-1", "chatfire",
                "https://my-proxy.example", "cipher", "1234", true, Instant.now(), Instant.now());

        impl.test("chatfire", new TestProviderCredentialRequestDTO(null, null));

        assertEquals("decrypted:cipher", probe.lastApiKey);
        assertEquals("https://my-proxy.example", probe.lastBaseUrl);
    }

    @Test
    void testRequestBaseUrlOverridesStored() {
        credentials.stored = new UserProviderCredential("uc_1", "user-1", "chatfire",
                "https://my-proxy.example", "cipher", "1234", true, Instant.now(), Instant.now());

        impl.test("chatfire",
                new TestProviderCredentialRequestDTO(null, "https://override.example"));

        assertEquals("https://override.example", probe.lastBaseUrl);
    }

    @Test
    void testRejectsUndecryptableStoredCredential() {
        credentials.stored = new UserProviderCredential("uc_1", "user-1", "chatfire",
                null, "bad-cipher", "1234", true, Instant.now(), Instant.now());

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> impl.test("chatfire", new TestProviderCredentialRequestDTO(null, null)));
        assertEquals("credential_unusable", problem.code());
    }

    @Test
    void testPropagatesProbeResult() {
        probe.next = new ProviderConnectivityProbe.ProbeResult(
                ProviderConnectivityProbe.ProbeResult.Status.INVALID_KEY, "密钥无效", 42);

        ProviderCredentialTestResponseDTO response = impl.test("chatfire",
                new TestProviderCredentialRequestDTO("sk-x", null));

        assertEquals("invalid_key", response.status());
        assertEquals("密钥无效", response.message());
        assertEquals(42, response.latencyMs());
    }

    @Test
    void rejectsMalformedBaseUrlOnSaveAndTest() {
        for (String badUrl : List.of("https://", "https://bad host", "ftp://example.com")) {
            ApiProblem saveErr = assertThrows(ApiProblem.class, () -> impl.save(
                    new SaveUserProviderCredentialRequestDTO("chatfire", "sk-x", badUrl, true)), badUrl);
            assertEquals(HttpStatus.BAD_REQUEST, saveErr.status());
            assertEquals("invalid_base_url", saveErr.code());

            ApiProblem testErr = assertThrows(ApiProblem.class, () -> impl.test("chatfire",
                    new TestProviderCredentialRequestDTO("sk-x", badUrl)), badUrl);
            assertEquals(HttpStatus.BAD_REQUEST, testErr.status());
            assertEquals("invalid_base_url", testErr.code());
        }
    }

    // ── fakes ────────────────────────────────────────────────────────────

    private static final class FakeCredentials implements UserProviderCredentialRepository {
        private UserProviderCredential stored;

        public List<UserProviderCredential> listByOwner(String ownerUserId) {
            return stored == null ? List.of() : List.of(stored);
        }

        public Optional<UserProviderCredential> find(String ownerUserId, String platformCode) {
            return Optional.ofNullable(stored);
        }

        public List<UserProviderCredential> listEnabledByOwner(String ownerUserId) {
            return listByOwner(ownerUserId);
        }

        public UserProviderCredential save(UserProviderCredential credential) { return credential; }
        public boolean delete(String ownerUserId, String platformCode) { return true; }
    }

    private static final class FakePlatforms implements PlatformRepository {
        private final Platform platform;
        private FakePlatforms(Platform platform) { this.platform = platform; }

        public List<Platform> listEnabled() { return List.of(platform); }
        public Optional<Platform> findByCode(String platformCode) {
            return platform.platformCode().equals(platformCode) ? Optional.of(platform) : Optional.empty();
        }
    }

    private static final class FakeProviders implements ProviderRepository {
        public List<ProviderEntity> listEnabled() {
            ProviderEntity entity = new ProviderEntity();
            entity.setPlatformCode("chatfire");
            entity.setBaseUrl("https://api.chatfire.example");
            entity.setEnabled(true);
            return List.of(entity);
        }

        public List<ProviderEntity> listAll() { return listEnabled(); }
        public ProviderEntity findById(String id) { return null; }
        public int upsert(String id, String platformCode, String displayName, String baseUrl,
                          String channelName, boolean enabled, int sortOrder, Instant now) { return 0; }
        public int upsertCredential(String providerInstanceId, String credentialName, String purpose,
                                    String secretCiphertext, boolean enabled, int sortOrder, Instant now) { return 0; }
        public int deleteById(String id) { return 0; }
    }

    private static final class IdentityCipher implements ProviderSecretCipher {
        public String encrypt(String plaintext) { return plaintext; }
        public String decrypt(String ciphertext) {
            return "bad-cipher".equals(ciphertext) ? null : "decrypted:" + ciphertext;
        }
    }

    private static final class FakeProbe implements ProviderConnectivityProbe {
        private String lastProtocol;
        private String lastBaseUrl;
        private String lastApiKey;
        private ProbeResult next = new ProbeResult(ProbeResult.Status.OK, "连接成功", 12);

        public ProbeResult probe(String protocol, String baseUrl, String apiKey) {
            this.lastProtocol = protocol;
            this.lastBaseUrl = baseUrl;
            this.lastApiKey = apiKey;
            return next;
        }
    }

    private static final class FakeEntitlements implements IEntitlementCase {
        private boolean allowed = true;

        @Override
        public EntitlementsResponseDTO resolveEntitlements() {
            return new EntitlementsResponseDTO(Map.of());
        }

        @Override
        public Map<String, Boolean> resolveEntitlements(String userId) {
            return Map.of();
        }

        @Override
        public void requireEntitlement(String userId, EntitlementFlag flag) {
            if (!allowed) {
                throw new ApiProblem(HttpStatus.FORBIDDEN, ENTITLEMENT_DENIED, "denied", false);
            }
        }
    }
}
