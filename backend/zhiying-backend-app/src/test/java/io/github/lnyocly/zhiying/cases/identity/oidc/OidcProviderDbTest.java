package io.github.lnyocly.zhiying.cases.identity.oidc;

import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderResponseDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.ExternalAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * V76 的真实 PostgreSQL 契约（Y6-PR1）：迁移可执行、列可读写、`unique (issuer, subject)` 生效、
 * 有外部身份的提供方删不掉（`on delete restrict`）。
 * <p>不依赖本地库状态：用固定 id 前缀自清理，flag 不参与。
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class OidcProviderDbTest {

    private static final String USER = "usr_v76_oidc";
    private static final String PROVIDER = "oidp_v76_oidc";
    private static final String ISSUER = "https://idp.example.test/v76";

    @Autowired
    OidcProviderRepository providers;

    @Autowired
    OidcProviderAdminCaseImpl providerAdminCase;

    @Autowired
    ExternalAccountRepository externalAccounts;

    @Autowired
    JdbcTemplate jdbc;

    @BeforeEach
    void cleanup() {
        jdbc.update("delete from identity_external_account where provider_id = ?", PROVIDER);
        jdbc.update("delete from identity_external_account where user_id = ?", USER);
        jdbc.update("delete from identity_oidc_provider where id = ? or code = 'v76-case-corp'", PROVIDER);
        jdbc.update("delete from identity_user where id = ?", USER);
        jdbc.update("""
                insert into identity_user (id, email, email_normalized, display_name, status, created_at, updated_at)
                values (?, ?, ?, ?, 'active', now(), now())
                """, USER, "v76-oidc@example.test", "v76-oidc@example.test", "V76 OIDC");
    }

    @Test
    void migrationV76IsApplied() {
        Integer applied = jdbc.queryForObject(
                "select count(*) from flyway_schema_history where version = '76' and success = true", Integer.class);
        assertEquals(1, applied);
    }

    @Test
    void providerRoundTripKeepsEverythingButPlaintextSecret() {
        providers.insert(provider());
        OidcProviderEntity loaded = providers.findEnabledByCode("v76-corp");

        assertNotNull(loaded);
        assertEquals(ISSUER, loaded.getIssuer());
        assertEquals("v76-client", loaded.getClientId());
        assertEquals("RS256", loaded.getSigningAlgs());
        assertEquals("openid email profile", loaded.getScopes());
        assertEquals("user", loaded.getDefaultRole());
        assertEquals("manual", loaded.getEmailLinkMode());
        assertTrue(loaded.isEnabled());
    }

    @Test
    void issuerSubjectMustBeUniqueAcrossProviders() {
        providers.insert(provider());
        ExternalAccountEntity first = identity("ext_v76_a");
        assertEquals(1, externalAccounts.insert(first));

        assertThrows(DuplicateKeyException.class, () -> externalAccounts.insert(identity("ext_v76_b")));
    }

    @Test
    void providerWithExternalIdentityCannotBeDeleted() {
        providers.insert(provider());
        externalAccounts.insert(identity("ext_v76_keep"));

        assertThrows(DataIntegrityViolationException.class, () -> providers.deleteById(PROVIDER));

        assertEquals(1L, externalAccounts.countByProviderId(PROVIDER));
        jdbc.update("delete from identity_external_account where provider_id = ?", PROVIDER);
        assertEquals(1, providers.deleteById(PROVIDER));
    }

    @Test
    void loginObservationIsUpdatedInPlace() {
        providers.insert(provider());
        externalAccounts.insert(identity("ext_v76_obs"));
        ExternalAccountEntity linked = externalAccounts.findByIssuerAndSubject(ISSUER, "subject-v76");

        Instant seenAt = Instant.now();
        externalAccounts.updateObservation(linked.getId(), "observed@example.test", true, seenAt);

        ExternalAccountEntity observed = externalAccounts.findByIssuerAndSubject(ISSUER, "subject-v76");
        assertEquals("observed@example.test", observed.getEmail());
        assertTrue(observed.isEmailVerified());
        assertNotNull(observed.getLastLoginAt());
    }

    /**
     * Y6-PR2 新增的三个按用户查询/删除方法在真实 PostgreSQL 上成立，而不只是测试替身上成立：
     * 登录方式列表、合并前的「其它 issuer」计数、解绑删除。
     */
    @Test
    void userScopedIdentityQueriesAndDeleteWorkOnRealPostgres() {
        providers.insert(provider());
        externalAccounts.insert(identity("ext_v76_u1"));
        externalAccounts.insert(new ExternalAccountEntity("ext_v76_u2", PROVIDER, "https://other.example.test",
                "subject-other", USER, "v76-oidc@example.test", true, Instant.now(), null));

        assertEquals(2, externalAccounts.findByUserId(USER).size());
        assertEquals(1L, externalAccounts.countByUserIdAndIssuerNot(USER, ISSUER));
        assertEquals(1, externalAccounts.deleteById("ext_v76_u1"));
        assertEquals(1, externalAccounts.findByUserId(USER).size());
    }

    @Test
    void adminCaseCreatePersistsGeneratedIdOnRealPostgres() {
        OidcProviderResponseDTO created = providerAdminCase.create(new OidcProviderRequestDTO(
                "v76-case-corp", "V76 Case IdP", "https://idp.example.test/v76-case",
                "v76-client", "test-secret", null, "RS256",
                null, null, false, "manual", "user", false, false));

        assertNotNull(created.id());
        assertTrue(created.id().startsWith("oidp_"));
        assertTrue(created.id().length() <= 40);
        assertNotNull(providers.findById(created.id()));
        providerAdminCase.delete(created.id());
    }

    private static OidcProviderEntity provider() {
        OidcProviderEntity provider = new OidcProviderEntity();
        provider.setId(PROVIDER);
        provider.setCode("v76-corp");
        provider.setDisplayName("V76 Corp IdP");
        provider.setIssuer(ISSUER);
        provider.setClientId("v76-client");
        provider.setClientSecretCipher("cipher-placeholder");
        provider.setScopes("openid email profile");
        provider.setSigningAlgs("RS256");
        provider.setEmailLinkMode("manual");
        provider.setDefaultRole("user");
        provider.setEnabled(true);
        provider.setCreatedAt(Instant.now());
        provider.setUpdatedAt(Instant.now());
        return provider;
    }

    private static ExternalAccountEntity identity(String id) {
        return new ExternalAccountEntity(id, PROVIDER, ISSUER, "subject-v76", USER,
                "v76-oidc@example.test", true, Instant.now(), null);
    }
}
