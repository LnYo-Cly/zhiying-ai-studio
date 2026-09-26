package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.EntitlementPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IUserProviderCredentialDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.ProviderPO;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.UserProviderCredentialPO;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * BYOK three-level routing (dec_E8F4D6E169105C16F3EB5013CA):
 * user credential → platform credential → env only when the DB route is missing.
 */
class ProviderResolverAdapterTest {

    private final FakeProviderDao providerDao = new FakeProviderDao();
    private final FakeUserCredentialDao userCredentialDao = new FakeUserCredentialDao();
    private final ProviderResolverAdapter resolver =
            new ProviderResolverAdapter(providerDao, userCredentialDao, new PassthroughCipher(), ALLOW_ALL);

    /** 推广期默认：旗标全开。 */
    private static final EntitlementPort ALLOW_ALL = (userId, flag) -> true;

    /** 旗标关闭形态：同一数据面，仅 EntitlementPort 恒 false。 */
    private ProviderResolverAdapter closedByokResolver() {
        return new ProviderResolverAdapter(providerDao, userCredentialDao, new PassthroughCipher(),
                (userId, flag) -> false);
    }

    @Test
    void lookupOverlaysEnabledUserCredential() {
        providerDao.add(instance("chatfire-1", "chatfire", "https://plat.example/", "plat-key", true));
        userCredentialDao.add(credential("u1", "chatfire", "https://user.example/", "user-key", true));

        ProviderResolver.Lookup lookup = resolver.lookup("chatfire-1", "u1");

        assertEquals(ProviderResolver.Presence.OK, lookup.presence());
        assertEquals("https://user.example/", lookup.provider().baseUrl());
        assertEquals("user-key", lookup.provider().apiKey());
    }

    @Test
    void lookupUserCredentialKeepsChannelBaseUrlWhenBlank() {
        providerDao.add(instance("chatfire-1", "chatfire", "https://plat.example/", "plat-key", true));
        userCredentialDao.add(credential("u1", "chatfire", null, "user-key", true));

        ProviderResolver.Lookup lookup = resolver.lookup("chatfire-1", "u1");

        assertEquals("https://plat.example/", lookup.provider().baseUrl());
        assertEquals("user-key", lookup.provider().apiKey());
    }

    @Test
    void lookupFallsToPlatformCredentialWhenNoUserCredential() {
        providerDao.add(instance("chatfire-1", "chatfire", "https://plat.example/", "plat-key", true));

        ProviderResolver.Lookup lookup = resolver.lookup("chatfire-1", "u1");

        assertEquals(ProviderResolver.Presence.OK, lookup.presence());
        assertEquals("plat-key", lookup.provider().apiKey());
    }

    @Test
    void lookupTreatsDisabledUserCredentialAsAbsent() {
        providerDao.add(instance("chatfire-1", "chatfire", "https://plat.example/", "plat-key", true));
        userCredentialDao.add(credential("u1", "chatfire", null, "user-key", false));

        ProviderResolver.Lookup lookup = resolver.lookup("chatfire-1", "u1");

        assertEquals("plat-key", lookup.provider().apiKey());
    }

    @Test
    void lookupHardStopsOnEnabledBrokenUserCredential() {
        providerDao.add(instance("chatfire-1", "chatfire", "https://plat.example/", "plat-key", true));
        userCredentialDao.add(credential("u1", "chatfire", null, "CORRUPT", true));

        ProviderResolver.Lookup lookup = resolver.lookup("chatfire-1", "u1");

        assertEquals(ProviderResolver.Presence.UNUSABLE, lookup.presence());
        assertFalse(lookup.allowsEnvFallback());
    }

    @Test
    void lookupDoesNotLeakUserCredentialAcrossUsers() {
        providerDao.add(instance("chatfire-1", "chatfire", "https://plat.example/", "plat-key", true));
        userCredentialDao.add(credential("u1", "chatfire", null, "user-key", true));

        ProviderResolver.Lookup lookup = resolver.lookup("chatfire-1", "u2");

        assertEquals("plat-key", lookup.provider().apiKey());
    }

    @Test
    void lookupDisabledInstanceIsDisabled() {
        providerDao.add(instance("chatfire-1", "chatfire", "https://plat.example/", "plat-key", false));

        ProviderResolver.Lookup lookup = resolver.lookup("chatfire-1", "u1");

        assertEquals(ProviderResolver.Presence.DISABLED, lookup.presence());
        assertFalse(lookup.allowsEnvFallback());
    }

    @Test
    void lookupMissingInstanceAllowsEnvFallback() {
        ProviderResolver.Lookup lookup = resolver.lookup("ghost", "u1");

        assertEquals(ProviderResolver.Presence.MISSING, lookup.presence());
        assertTrue(lookup.allowsEnvFallback());
    }

    @Test
    void resolveForMissingRouteReturnsNull() {
        assertNull(resolver.resolveFor("u1", "model-x", "video", "generate", "video"));
    }

    @Test
    void resolveForDeadRouteHardStops() {
        providerDao.addRoute("model-x", instance("ch-a", "chatfire", "https://a.example/", "", true));

        assertThrows(IllegalStateException.class,
                () -> resolver.resolveFor("u1", "model-x", "video", "generate", "video"));
    }

    @Test
    void resolveForByokWinsOverPlatform() {
        providerDao.addRoute("model-x", instance("ch-a", "chatfire", "https://a.example/", "plat-key", true));
        userCredentialDao.add(credential("u1", "chatfire", null, "user-key", true));

        ProviderResolver.ResolvedProvider resolved =
                resolver.resolveFor("u1", "model-x", "video", "generate", "video");

        assertEquals("user-key", resolved.apiKey());
    }

    @Test
    void resolveForFallsToSiblingChannel() {
        ProviderPO dead = instance("ch-dead", "chatfire", "https://dead.example/", "", true);
        ProviderPO live = instance("ch-live", "agnes", "https://live.example/", "live-key", true);
        providerDao.addRoute("model-x", dead, live);

        ProviderResolver.ResolvedProvider resolved =
                resolver.resolveFor("u1", "model-x", "video", "generate", "video");

        assertEquals("live-key", resolved.apiKey());
    }

    @Test
    void resolveAllForDeadRouteHardStops() {
        providerDao.addRoute("model-x",
                instance("ch-a", "chatfire", "https://a.example/", "", true),
                instance("ch-b", "agnes", "https://b.example/", null, true));

        assertThrows(IllegalStateException.class,
                () -> resolver.resolveAllFor("u1", "model-x", "image", "generate", "image"));
    }

    @Test
    void resolveAllForReturnsUsableSubset() {
        providerDao.addRoute("model-x",
                instance("ch-dead", "chatfire", "https://dead.example/", "", true),
                instance("ch-live", "agnes", "https://live.example/", "live-key", true));

        List<ProviderResolver.ResolvedProvider> resolved =
                resolver.resolveAllFor("u1", "model-x", "image", "generate", "image");

        assertEquals(1, resolved.size());
        assertEquals("ch-live", resolved.get(0).id());
    }

    @Test
    void lookupFallsBackToPlatformWhenByokEntitlementClosed() {
        // entitlements-v1 消费侧门禁：byok_enabled=false → 存量凭据不叠加，回落平台凭据。
        providerDao.add(instance("chatfire-1", "chatfire", "https://plat.example/", "plat-key", true));
        userCredentialDao.add(credential("u1", "chatfire", "https://user.example/", "user-key", true));

        ProviderResolver.Lookup lookup = closedByokResolver().lookup("chatfire-1", "u1");

        assertEquals(ProviderResolver.Presence.OK, lookup.presence());
        assertEquals("plat-key", lookup.provider().apiKey());
        assertEquals("https://plat.example/", lookup.provider().baseUrl());
        assertEquals("platform", lookup.provider().owner());
    }

    @Test
    void resolveForFallsBackToPlatformChannelWhenByokClosed() {
        providerDao.addRoute("model-x", instance("ch-a", "chatfire", "https://a.example/", "plat-key", true));
        userCredentialDao.add(credential("u1", "chatfire", null, "user-key", true));

        ProviderResolver.ResolvedProvider resolved =
                closedByokResolver().resolveFor("u1", "model-x", "video", "generate", "video");

        assertEquals("plat-key", resolved.apiKey());
        assertEquals("platform", resolved.owner());
    }

    @Test
    void resolveAllForYieldsOnlyPlatformOwnersWhenByokClosed() {
        providerDao.addRoute("model-x",
                instance("ch-a", "chatfire", "https://a.example/", "plat-a", true),
                instance("ch-b", "agnes", "https://b.example/", "plat-b", true));
        userCredentialDao.add(credential("u1", "chatfire", null, "user-key", true));

        List<ProviderResolver.ResolvedProvider> resolved =
                closedByokResolver().resolveAllFor("u1", "model-x", "image", "generate", "image");

        assertEquals(2, resolved.size());
        assertTrue(resolved.stream().allMatch(p -> "platform".equals(p.owner())));
    }

    @Test
    void resolveAllForAppliesByokOverlayPerPlatform() {
        providerDao.addRoute("model-x",
                instance("ch-a", "chatfire", "https://a.example/", "plat-a", true),
                instance("ch-b", "agnes", "https://b.example/", "plat-b", true));
        userCredentialDao.add(credential("u1", "chatfire", null, "user-key", true));

        List<ProviderResolver.ResolvedProvider> resolved =
                resolver.resolveAllFor("u1", "model-x", "image", "generate", "image");

        assertEquals(2, resolved.size());
        assertEquals("user-key", resolved.get(0).apiKey());
        assertEquals("user:u1", resolved.get(0).owner());
        assertEquals("plat-b", resolved.get(1).apiKey());
        assertEquals("platform", resolved.get(1).owner());
    }

    private static ProviderPO instance(String id, String platformCode, String baseUrl,
                                       String apiKeyCipher, boolean enabled) {
        ProviderPO po = new ProviderPO();
        po.setId(id);
        po.setPlatformCode(platformCode);
        po.setBaseUrl(baseUrl);
        po.setApiKeyCipher(apiKeyCipher);
        po.setEnabled(enabled);
        po.setWeight(1);
        return po;
    }

    private static UserProviderCredentialPO credential(String owner, String platformCode,
                                                       String baseUrl, String cipher, boolean enabled) {
        UserProviderCredentialPO po = new UserProviderCredentialPO();
        po.setCredentialId("uc_" + owner + "_" + platformCode);
        po.setOwnerUserId(owner);
        po.setPlatformCode(platformCode);
        po.setBaseUrl(baseUrl);
        po.setSecretCiphertext(cipher);
        po.setSecretLast4("1234");
        po.setEnabled(enabled);
        po.setCreatedAt(Instant.now());
        po.setUpdatedAt(Instant.now());
        return po;
    }

    /** Identity cipher; "CORRUPT" simulates undecryptable material. */
    private static final class PassthroughCipher implements ProviderSecretCipher {
        public String encrypt(String plaintext) { return plaintext; }
        public String decrypt(String ciphertext) {
            if ("CORRUPT".equals(ciphertext)) throw new IllegalStateException("decryption failed");
            return ciphertext;
        }
    }

    private static final class FakeProviderDao implements IProviderDao {
        private final Map<String, ProviderPO> byId = new HashMap<>();
        private final Map<String, List<ProviderPO>> routes = new HashMap<>();

        void add(ProviderPO po) { byId.put(po.getId(), po); }

        void addRoute(String modelId, ProviderPO... channels) {
            routes.computeIfAbsent(modelId, k -> new ArrayList<>()).addAll(List.of(channels));
        }

        public List<ProviderPO> listEnabled() { return List.of(); }
        public List<ProviderPO> listAll() { return List.of(); }
        public ProviderPO findById(String id) { return byId.get(id); }
        public int upsert(String id, String platformCode, String displayName, String baseUrl,
                          boolean enabled, int sortOrder, String channelName, Instant now) { return 0; }
        public int upsertCredential(String providerInstanceId, String credentialName, String purpose,
                                    String secretCiphertext, boolean enabled, int sortOrder, Instant now) { return 0; }
        public int deleteById(String id) { return 0; }
        public List<ProviderPO> findRoutes(String modelId, String modality, String operation,
                                         String credentialPurpose) {
            return routes.getOrDefault(modelId, List.of());
        }
    }

    private static final class FakeUserCredentialDao implements IUserProviderCredentialDao {
        private final Map<String, UserProviderCredentialPO> rows = new HashMap<>();

        void add(UserProviderCredentialPO po) {
            rows.put(po.getOwnerUserId() + "|" + po.getPlatformCode(), po);
        }

        public List<UserProviderCredentialPO> listByOwner(String ownerUserId) { return List.of(); }
        public UserProviderCredentialPO find(String ownerUserId, String platformCode) {
            return rows.get(ownerUserId + "|" + platformCode);
        }
        public List<UserProviderCredentialPO> listEnabledByOwner(String ownerUserId) { return List.of(); }
        public int upsert(UserProviderCredentialPO entity) { return 0; }
        public int delete(String ownerUserId, String platformCode) { return 0; }
    }
}
