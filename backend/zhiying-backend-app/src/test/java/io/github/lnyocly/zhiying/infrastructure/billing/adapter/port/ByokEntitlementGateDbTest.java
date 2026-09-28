package io.github.lnyocly.zhiying.infrastructure.billing.adapter.port;

import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.IProviderDao;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * entitlements-v1 consumer-side gate, real-DB negative path (real PG + MyBatis + jsonb):
 * byok_enabled=false -> resolution falls back to the platform credential, owner=platform
 * (the value provider_call_log.owner records); the credential row survives and the flag
 * re-enable restores BYOK overlay. Whole test runs inside a rolled-back transaction.
 */
@SpringBootTest(properties = {
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
@Transactional
class ByokEntitlementGateDbTest {

    private static final String USER = "u_byok_gate_it";
    private static final String PLAN = "plan_byok_gate_it";
    private static final String PROVIDER = "prov_byok_gate_it";
    private static final Instant NOW = Instant.now();

    @Autowired IProviderDao providerDao;
    @Autowired ProviderResolver resolver;
    @Autowired ProviderSecretCipher cipher;
    @Autowired UserRepository users;
    @Autowired SubscriptionRepository subscriptions;
    @Autowired UserProviderCredentialRepository credentials;

    @Test
    void flagOffFallsBackToPlatformOwnerAndFlagOnRestoresByok() {
        // Fixture: provider + platform credential (encrypted with the test master key so
        // the context cipher can decrypt it); user + active subscription on a scratch
        // plan; a stored BYOK credential row for (user, openai).
        providerDao.upsert(PROVIDER, "openai", "gate-it", "https://plat.example/", true, 999, "gate", NOW);
        providerDao.upsertCredential(PROVIDER, "main", "general",
                cipher.encrypt("plat-secret"), true, 0, NOW);
        users.insert(new UserEntity(USER, "byok-gate-it@example.test", "byok-gate-it@example.test",
                "gate", "active", NOW, NOW));
        credentials.save(new UserProviderCredential("uc_byok_gate_it", USER, "openai", null,
                cipher.encrypt("byok-secret"), "cret", true, NOW, NOW));
        subscriptions.upsertPlan(PLAN, "gate", 0, 0, "free", 1, true, 999,
                Map.of("byok_enabled", true), NOW);
        subscriptions.upsertSubscription(USER, PLAN, null, NOW);

        // Flag on: BYOK overlay wins, owner=user:<id>
        ProviderResolver.Lookup byok = resolver.lookup(PROVIDER, USER);
        assertEquals(ProviderResolver.Presence.OK, byok.presence());
        assertEquals("byok-secret", byok.provider().apiKey());
        assertEquals("user:" + USER, byok.provider().owner());
        assertEquals(Set.of("openai"), credentials.enabledPlatformCodes(USER));

        // Flag off: no overlay -> platform credential + owner=platform; coverage set is
        // empty (catalogScope/credit bypass read official scope); the credential row
        // stays stored and enabled.
        subscriptions.upsertPlan(PLAN, "gate", 0, 0, "free", 1, true, 999,
                Map.of("byok_enabled", false), NOW);

        ProviderResolver.Lookup closed = resolver.lookup(PROVIDER, USER);
        assertEquals(ProviderResolver.Presence.OK, closed.presence());
        assertEquals("plat-secret", closed.provider().apiKey());
        assertEquals("platform", closed.provider().owner());
        assertTrue(credentials.enabledPlatformCodes(USER).isEmpty());
        UserProviderCredential kept = credentials.find(USER, "openai").orElseThrow();
        assertTrue(kept.enabled());

        // Flag back on: the same row is consumed again -- fallback is non-destructive.
        subscriptions.upsertPlan(PLAN, "gate", 0, 0, "free", 1, true, 999,
                Map.of("byok_enabled", true), NOW);

        ProviderResolver.Lookup restored = resolver.lookup(PROVIDER, USER);
        assertEquals("byok-secret", restored.provider().apiKey());
        assertEquals("user:" + USER, restored.provider().owner());
        assertEquals(Set.of("openai"), credentials.enabledPlatformCodes(USER));
    }
}
