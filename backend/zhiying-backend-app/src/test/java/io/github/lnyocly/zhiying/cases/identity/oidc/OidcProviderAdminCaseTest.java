package io.github.lnyocly.zhiying.cases.identity.oidc;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.OidcProviderClient;
import io.github.lnyocly.zhiying.domain.identity.model.OidcProviderMetadata;
import io.github.lnyocly.zhiying.domain.identity.model.OidcTokenResponse;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUserInfo;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.ExternalAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.infrastructure.billing.adapter.port.ProviderSecretCipherAdapter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Y6-PR1 管理端提供方配置（§5.1/§5.2）：secret 不回显、留空不改、有关联时 409、default_role=admin 被拒。
 */
class OidcProviderAdminCaseTest {

    private final FakeProviders providers = new FakeProviders();
    private final FakeExternalAccounts accounts = new FakeExternalAccounts();
    private final FakeUsers users = new FakeUsers();
    private final FakeClient client = new FakeClient();
    private final AuditLogCaseImpl audit = mock(AuditLogCaseImpl.class);
    private final CurrentUserPort currentUser = mock(CurrentUserPort.class);
    private final ProviderSecretCipherAdapter cipher = new ProviderSecretCipherAdapter("test-only-master-key");

    private OidcProviderAdminCaseImpl providerCase;

    @BeforeEach
    void wire() {
        when(currentUser.userId()).thenReturn("usr_admin");
        providerCase = new OidcProviderAdminCaseImpl(
                providers, accounts, users, cipher, client, audit, currentUser, false);
    }

    @Test
    void clientSecretIsStoredEncryptedAndNeverEchoed() throws Exception {
        OidcProviderResponseDTO created = providerCase.create(request("corp", "super-secret-value"));

        assertTrue(created.id().startsWith("oidp_"));
        assertTrue(created.id().length() <= 40, "id must fit identity_oidc_provider.id varchar(40): " + created.id());
        assertTrue(created.clientSecretConfigured());
        String json = new ObjectMapper().writeValueAsString(created);
        assertFalse(json.contains("super-secret-value"), json);
        assertFalse(json.toLowerCase().contains("secret\":"), json);
        String stored = providers.findByCode("corp").getClientSecretCipher();
        assertNotEquals("super-secret-value", stored);
        assertEquals("super-secret-value", cipher.decrypt(stored));
        assertTrue(client.invalidated.contains("https://idp.example.test"));
    }

    @Test
    void blankSecretOnUpdateKeepsExistingCipher() {
        OidcProviderResponseDTO created = providerCase.create(request("corp", "super-secret-value"));
        String before = providers.findById(created.id()).getClientSecretCipher();

        providerCase.update(created.id(), request("corp", ""));

        assertEquals(before, providers.findById(created.id()).getClientSecretCipher());
        assertTrue(providers.findById(created.id()).isEnabled());
    }

    @Test
    void deletingProviderWithLinkedIdentitiesReturns409() {
        OidcProviderResponseDTO created = providerCase.create(request("corp", "s"));
        accounts.rows.add(new ExternalAccountEntity("ext_1", created.id(), "https://idp.example.test",
                "subject-1", "usr_1", null, false, Instant.now(), null));

        ApiProblem conflict = assertThrows(ApiProblem.class, () -> providerCase.delete(created.id()));

        assertEquals(HttpStatus.CONFLICT, conflict.status());
        assertEquals("oidc_provider_in_use", conflict.code());
        assertTrue(providers.findById(created.id()) != null);
    }

    @Test
    void deletingUnusedProviderSucceeds() {
        OidcProviderResponseDTO created = providerCase.create(request("corp", "s"));

        providerCase.delete(created.id());

        assertEquals(null, providers.findById(created.id()));
    }

    @Test
    void concurrentBindDuringDeleteTranslatesFkViolationTo409() {
        OidcProviderResponseDTO created = providerCase.create(request("corp", "s"));
        providers.failDeleteWithFk = true;

        ApiProblem conflict = assertThrows(ApiProblem.class, () -> providerCase.delete(created.id()));

        assertEquals(HttpStatus.CONFLICT, conflict.status());
        assertEquals("oidc_provider_in_use", conflict.code());
    }

    @Test
    void adminDefaultRoleIsRejected() {
        OidcProviderRequestDTO request = new OidcProviderRequestDTO("corp", "Corp", "https://idp.example.test",
                "client", "s", null, "RS256", null, null, false, "manual", "admin", false, true);

        ApiProblem rejected = assertThrows(ApiProblem.class, () -> providerCase.create(request));

        assertEquals(HttpStatus.BAD_REQUEST, rejected.status());
        assertTrue(rejected.getMessage().contains("defaultRole"), rejected.getMessage());
    }

    @Test
    void issuerMustBeHttpsUnlessLoopbackDevelopmentSwitchIsOn() {
        OidcProviderRequestDTO plainHttp = new OidcProviderRequestDTO("corp", "Corp", "http://idp.example.test",
                "client", "s", null, "RS256", null, null, null, null, null, null, null);
        ApiProblem rejected = assertThrows(ApiProblem.class, () -> providerCase.create(plainHttp));
        assertEquals("oidc_issuer_invalid", rejected.code());

        OidcProviderAdminCaseImpl development = new OidcProviderAdminCaseImpl(
                providers, accounts, users, cipher, client, audit, currentUser, true);
        OidcProviderResponseDTO loopback = development.create(new OidcProviderRequestDTO(
                "local", "Local", "http://127.0.0.1:8080/", "client", "s", null, "RS256",
                null, null, null, null, null, null, null));
        assertEquals("http://127.0.0.1:8080", loopback.issuer());
    }

    @Test
    void signingAlgorithmOutsideWhitelistIsRejected() {
        OidcProviderRequestDTO request = new OidcProviderRequestDTO("corp", "Corp", "https://idp.example.test",
                "client", "s", null, "HS256", null, null, null, null, null, null, null);

        ApiProblem rejected = assertThrows(ApiProblem.class, () -> providerCase.create(request));

        assertEquals("oidc_signing_alg_invalid", rejected.code());
    }

    @Test
    void duplicateCodeIsRejected() {
        providerCase.create(request("corp", "s"));

        ApiProblem conflict = assertThrows(ApiProblem.class, () -> providerCase.create(request("corp", "s")));

        assertEquals(HttpStatus.CONFLICT, conflict.status());
        assertEquals("oidc_provider_code_taken", conflict.code());
    }

    /** 设计 §5.3：保存会让某个 admin/staff 完全无法登录时拒绝，且不落库。 */
    @Test
    void savingProviderThatLocksAdminReturns409AndDoesNotPersist() {
        users.put(user("usr_admin", "ops@corp.test", "admin", "active"));

        ApiProblem locked = assertThrows(ApiProblem.class,
                () -> providerCase.create(request("corp", "s", "corp.test")));

        assertEquals(HttpStatus.CONFLICT, locked.status());
        assertEquals("identity_sso_lockout", locked.code());
        assertTrue(providers.findAll().isEmpty(), "拒绝保存时不得落库");
    }

    /** 该 admin 已有启用提供方的外部身份时允许保存（§5.3）。 */
    @Test
    void allowsSaveWhenAdminHasIdentityOnEnabledProvider() {
        users.put(user("usr_admin", "ops@corp.test", "admin", "active"));
        OidcProviderResponseDTO sso = providerCase.create(request("corp-sso", "s", null));
        accounts.insert(new ExternalAccountEntity("ext_1", sso.id(), "https://idp.example.test", "subject-1",
                "usr_admin", "ops@corp.test", true, Instant.now(), null));

        OidcProviderResponseDTO enforced = providerCase.create(request("corp", "s", "corp.test"));

        assertTrue(enforced.enforceForDomains().contains("corp.test"));
        assertEquals(2, providers.findAll().size());
    }

    /** 被锁的是其他管理员、不是当前操作者时同样拒绝（§5.3）。 */
    @Test
    void rejectsWhenOtherStaffWouldBeLocked() {
        users.put(user("usr_admin", "ops@safe.test", "admin", "active"));
        users.put(user("usr_staff", "staff@corp.test", "staff", "active"));

        ApiProblem locked = assertThrows(ApiProblem.class,
                () -> providerCase.create(request("corp", "s", "corp.test")));

        assertEquals("identity_sso_lockout", locked.code());
        assertTrue(providers.findAll().isEmpty());
    }

    /**
     * 裁决 #15：issuer 变更视为新提供方，旧 issuer 下的外部身份登录时再也匹配不上。
     * 强制域里的 admin 只有旧 issuer 的身份时，改 issuer 等于把他锁死，必须拒绝。
     */
    @Test
    void rejectsIssuerChangeThatOrphansAdminIdentityInEnforcedDomain() {
        users.put(user("usr_admin", "ops@corp.test", "admin", "active"));
        OidcProviderResponseDTO sso = providerCase.create(request("corp-sso", "s", null));
        accounts.insert(new ExternalAccountEntity("ext_1", sso.id(), "https://idp.example.test", "subject-1",
                "usr_admin", "ops@corp.test", true, Instant.now(), null));
        providerCase.update(sso.id(), request("corp-sso", null, "corp.test"));

        ApiProblem locked = assertThrows(ApiProblem.class, () -> providerCase.update(sso.id(),
                new OidcProviderRequestDTO("corp-sso", "Corp IdP", "https://idp-new.example.test", "client-id", null,
                        "openid email profile", "RS256", null, "corp.test", false, "manual", "user", false, true)));

        assertEquals("identity_sso_lockout", locked.code());
        assertEquals("https://idp.example.test", providers.findById(sso.id()).getIssuer(), "拒绝保存时不得落库");
    }

    private static UserEntity user(String id, String email, String role, String status) {
        return new UserEntity(id, email, email, email, status, role, Instant.now(), Instant.now());
    }

    private static OidcProviderRequestDTO request(String code, String secret) {
        return new OidcProviderRequestDTO(code, "Corp IdP", "https://idp.example.test/", "client-id", secret,
                "openid email profile", "RS256", null, null, false, "manual", "user", false, true);
    }

    private static OidcProviderRequestDTO request(String code, String secret, String enforceForDomains) {
        return new OidcProviderRequestDTO(code, "Corp IdP", "https://idp.example.test/", "client-id", secret,
                "openid email profile", "RS256", null, enforceForDomains, false, "manual", "user", false, true);
    }

    /** 提供方保存路径上的锁死检查只读全量用户；这里用最直白的 Map 替身。 */
    private static final class FakeUsers implements UserRepository {
        private final Map<String, UserEntity> byId = new LinkedHashMap<>();

        void put(UserEntity user) {
            byId.put(user.getId(), user);
        }

        public UserEntity findById(String id) { return byId.get(id); }
        public UserEntity findByEmailNormalized(String emailNormalized) {
            return byId.values().stream().filter(user -> user.getEmailNormalized().equals(emailNormalized))
                    .findFirst().orElse(null);
        }
        public String findRoleById(String id) { return byId.containsKey(id) ? byId.get(id).getRole() : null; }
        public List<String> listActiveIds() { return byId.values().stream().map(UserEntity::getId).toList(); }
        public List<UserEntity> findAll() { return new ArrayList<>(byId.values()); }
        public int insert(UserEntity user) { byId.put(user.getId(), user); return 1; }
        public int updateStatus(String id, String status, Instant updatedAt) { return 1; }
        public int updateRole(String id, String role, Instant updatedAt) { return 1; }
    }

    private static final class FakeProviders implements OidcProviderRepository {
        private final Map<String, OidcProviderEntity> byId = new LinkedHashMap<>();

        public List<OidcProviderEntity> findAll() { return new ArrayList<>(byId.values()); }
        public List<OidcProviderEntity> findEnabled() { return findAll(); }
        public OidcProviderEntity findById(String id) { return byId.get(id); }

        public OidcProviderEntity findByCode(String code) {
            return byId.values().stream().filter(row -> row.getCode().equals(code)).findFirst().orElse(null);
        }

        public OidcProviderEntity findEnabledByCode(String code) {
            OidcProviderEntity provider = findByCode(code);
            return provider != null && provider.isEnabled() ? provider : null;
        }

        public int insert(OidcProviderEntity provider) {
            if (findByCode(provider.getCode()) != null) {
                throw new DuplicateKeyException("identity_oidc_provider_code_key");
            }
            byId.put(provider.getId(), provider);
            return 1;
        }

        public int update(OidcProviderEntity provider) {
            byId.put(provider.getId(), provider);
            return 1;
        }

        boolean failDeleteWithFk;

        public int deleteById(String id) {
            if (failDeleteWithFk) {
                throw new org.springframework.dao.DataIntegrityViolationException("identity_external_account_provider_id_fkey");
            }
            return byId.remove(id) == null ? 0 : 1;
        }
    }

    private static final class FakeExternalAccounts implements ExternalAccountRepository {
        private final List<ExternalAccountEntity> rows = new ArrayList<>();

        public ExternalAccountEntity findByIssuerAndSubject(String issuer, String subject) {
            return rows.stream().filter(row -> row.getIssuer().equals(issuer) && row.getSubject().equals(subject))
                    .findFirst().orElse(null);
        }

        public ExternalAccountEntity findByUserIdAndIssuer(String userId, String issuer) {
            return rows.stream().filter(row -> row.getUserId().equals(userId) && row.getIssuer().equals(issuer))
                    .findFirst().orElse(null);
        }

        public long countByUserIdAndIssuerNot(String userId, String issuer) {
            return rows.stream()
                    .filter(row -> row.getUserId().equals(userId) && !row.getIssuer().equals(issuer))
                    .count();
        }

        public java.util.List<ExternalAccountEntity> findByUserId(String userId) {
            return rows.stream().filter(row -> row.getUserId().equals(userId)).toList();
        }

        public long countByProviderId(String providerId) {
            return rows.stream().filter(row -> row.getProviderId().equals(providerId)).count();
        }

        public int insert(ExternalAccountEntity account) {
            rows.add(account);
            return 1;
        }

        public int updateObservation(String id, String email, boolean emailVerified, Instant lastLoginAt) {
            return 1;
        }

        public int deleteById(String id) {
            return rows.removeIf(row -> row.getId().equals(id)) ? 1 : 0;
        }
    }

    private static final class FakeClient implements OidcProviderClient {
        private final List<String> invalidated = new ArrayList<>();

        public OidcProviderMetadata metadata(String issuer) {
            return new OidcProviderMetadata(issuer, issuer + "/authorize", issuer + "/token",
                    issuer + "/jwks", null, List.of("RS256"));
        }

        public OidcTokenResponse exchangeCode(String issuer, String clientId, String clientSecret,
                                              String code, String redirectUri, String codeVerifier) {
            return new OidcTokenResponse("id-token", "access-token");
        }

        public OidcUserInfo userInfo(String issuer, String accessToken) {
            return new OidcUserInfo("subject-1", null, null, null);
        }

        public void invalidate(String issuer) { invalidated.add(issuer); }
    }
}
