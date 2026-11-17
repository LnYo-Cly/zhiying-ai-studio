package io.github.lnyocly.zhiying.cases.identity.oidc;

import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.IdTokenVerifier;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.OidcLoginAttemptStore;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.OidcProviderClient;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.SessionTokenPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.ExternalAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenClaims;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenExpectations;
import io.github.lnyocly.zhiying.domain.identity.model.OidcLoginAttempt;
import io.github.lnyocly.zhiying.domain.identity.model.OidcTokenResponse;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUserInfo;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.api.identity.dto.OidcCallbackRequestDTO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Y6-PR2 账号策略（设计 §4.2、§4.3、§8 负向 10）：域名限制、自动建号、邮箱合并。
 * <p>真实 {@link OidcLoginCaseImpl} + 真实 {@link OidcAccountLinking}，仓储与计费/审计用替身。
 * 「不写 identity_user_credential」由结构保证：{@link OidcAccountLinking} 不依赖
 * {@code UserCredentialRepository}，没有可写凭证的路径。
 */
class OidcAccountLinkingCaseTest {

    private static final String CODE = "corp-idp";
    private static final String ISSUER = "https://idp.example.test";
    private static final String STATE = "state-1";

    private final OidcProviderEntity provider = provider();
    private final OidcProviderRepository providers = mock(OidcProviderRepository.class);
    private final ExternalAccountRepository accounts = mock(ExternalAccountRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final CreditCaseImpl creditService = mock(CreditCaseImpl.class);
    private final SubscriptionCaseImpl subscriptionService = mock(SubscriptionCaseImpl.class);
    private final AuditLogCaseImpl audit = mock(AuditLogCaseImpl.class);
    private final CurrentUserPort currentUser = mock(CurrentUserPort.class);
    private final OidcProviderClient client = mock(OidcProviderClient.class);
    private final FakeVerifier verifier = new FakeVerifier();
    private final InMemoryAttempts attempts = new InMemoryAttempts();
    private final FakeSessions sessions = new FakeSessions();

    private OidcLoginCaseImpl oidcCase;

    @BeforeEach
    void wire() {
        when(providers.findEnabledByCode(CODE)).thenReturn(provider);
        when(client.exchangeCode(any(), any(), any(), any(), any(), any()))
                .thenReturn(new OidcTokenResponse("id-token", "idp-access-token"));
        oidcCase = new OidcLoginCaseImpl(
                providers, accounts, attempts, client, verifier, sessions, users,
                new OidcAccountLinking(users, accounts, creditService, subscriptionService, audit),
                plaintextCipher(), audit, currentUser, "https://app.example.test/api/backend", 120);
    }

    // ---------- 域名限制（§4.3 末段、§8 负向 10） ----------

    @Test
    void redirectsToEmailDomainNotAllowedWhenDomainOutsideAllowList() {
        provider.setAllowedEmailDomains("example.test");
        verifier.claims("subject-1", "creator@other.test", true, "Creator");

        assertEquals("/login?oidcError=oidc_email_domain_not_allowed", callback());
        assertNull(sessions.lastCreatedFor, "拒绝时不得签发会话");
    }

    @Test
    void doesNotMatchSuffixDomain() {
        provider.setAllowedEmailDomains("example.test");
        verifier.claims("subject-1", "creator@evil-example.test", true, "Creator");

        assertEquals("/login?oidcError=oidc_email_domain_not_allowed", callback());
        assertNull(sessions.lastCreatedFor);
    }

    @Test
    void emptyAllowedDomainsMeansNoRestriction() {
        provider.setAllowedEmailDomains(null);
        verifier.claims("subject-1", "creator@anywhere.test", true, "Creator");
        when(accounts.findByIssuerAndSubject(ISSUER, "subject-1"))
                .thenReturn(new ExternalAccountEntity("ext_1", provider.getId(), ISSUER, "subject-1", "usr_1",
                        "creator@anywhere.test", true, Instant.now(), null));
        when(users.findById("usr_1")).thenReturn(activeUser("usr_1", "creator@anywhere.test"));

        assertEquals("/canvas", callback());
        assertEquals("usr_1", sessions.lastCreatedFor);
    }

    @Test
    void rejectsWhenEmailMissingAndAllowListConfigured() {
        provider.setAllowedEmailDomains("example.test");
        verifier.claims("subject-1", null, true, "Creator");

        assertEquals("/login?oidcError=oidc_email_domain_not_allowed", callback());
        assertNull(sessions.lastCreatedFor);
    }

    // ---------- 自动建号（§4.2） ----------

    @Test
    void autoProvisionOffRedirectsAccountNotLinkedWithoutCreatingUser() {
        provider.setAutoProvision(false);
        verifier.claims("subject-1", "new@example.test", true, "New User");

        assertEquals("/login?oidcError=account_not_linked", callback());
        verify(users, never()).insert(any());
        verify(accounts, never()).insert(any());
        assertNull(sessions.lastCreatedFor);
    }

    @Test
    void autoProvisionCreatesActiveUserWithoutCredentialAndOnboardsCredits() {
        provider.setAutoProvision(true);
        provider.setDefaultRole("staff");
        provider.setAllowedEmailDomains("example.test");
        verifier.claims("subject-7", "new@example.test", false, "New User");

        assertEquals("/canvas", callback());

        ArgumentCaptor<UserEntity> created = ArgumentCaptor.forClass(UserEntity.class);
        verify(users).insert(created.capture());
        UserEntity user = created.getValue();
        assertEquals("active", user.getStatus());
        assertEquals("staff", user.getRole());
        assertEquals("new@example.test", user.getEmailNormalized());
        assertEquals("New User", user.getDisplayName());
        verify(creditService).onboardNewUser(user.getId(), subscriptionService);

        ArgumentCaptor<ExternalAccountEntity> identity = ArgumentCaptor.forClass(ExternalAccountEntity.class);
        verify(accounts).insert(identity.capture());
        assertEquals(user.getId(), identity.getValue().getUserId());
        assertEquals("subject-7", identity.getValue().getSubject());
        assertEquals(ISSUER, identity.getValue().getIssuer());

        assertEquals(user.getId(), sessions.lastCreatedFor);
        assertAudit("auth.oidc.provision", "new@example.test", "subject-7");
    }

    @Test
    void autoProvisionRequiresDomainAllowListOrVerifiedEmail() {
        provider.setAutoProvision(true);
        provider.setAllowedEmailDomains(null);
        verifier.claims("subject-1", "new@example.test", false, "New User");

        assertEquals("/login?oidcError=account_not_linked", callback());
        verify(users, never()).insert(any());
    }

    // ---------- 邮箱合并（§4.3） ----------

    @Test
    void manualLinkModeDoesNotMerge() {
        provider.setEmailLinkMode("manual");
        verifier.claims("subject-1", "creator@example.test", true, "Creator");
        when(users.findByEmailNormalized("creator@example.test")).thenReturn(activeUser("usr_1", "creator@example.test"));

        assertEquals("/login?oidcError=account_not_linked", callback());
        verify(accounts, never()).insert(any());
        assertNull(sessions.lastCreatedFor);
    }

    @Test
    void mergeRequiresVerifiedEmail() {
        provider.setEmailLinkMode("auto");
        when(users.findByEmailNormalized("creator@example.test")).thenReturn(activeUser("usr_1", "creator@example.test"));

        verifier.claims("subject-1", "creator@example.test", false, "Creator");
        assertEquals("/login?oidcError=account_not_linked", callback());

        verifier.claims("subject-1", "creator@example.test", null, "Creator");
        assertEquals("/login?oidcError=account_not_linked", callback());

        verify(accounts, never()).insert(any());
    }

    @Test
    void mergeRejectsDisabledTargetUser() {
        provider.setEmailLinkMode("auto");
        UserEntity disabled = activeUser("usr_1", "creator@example.test");
        disabled.setStatus("disabled");
        when(users.findByEmailNormalized("creator@example.test")).thenReturn(disabled);
        verifier.claims("subject-1", "creator@example.test", true, "Creator");

        assertEquals("/login?oidcError=account_not_linked", callback());
        verify(accounts, never()).insert(any());
    }

    @Test
    void mergeRejectsUserWithOtherIssuerIdentity() {
        provider.setEmailLinkMode("auto");
        when(users.findByEmailNormalized("creator@example.test")).thenReturn(activeUser("usr_1", "creator@example.test"));
        when(accounts.countByUserIdAndIssuerNot("usr_1", ISSUER)).thenReturn(1L);
        verifier.claims("subject-1", "creator@example.test", true, "Creator");

        assertEquals("/login?oidcError=account_not_linked", callback());
        verify(accounts, never()).insert(any());
    }

    @Test
    void mergeSucceedsAndAuditsAutolink() {
        provider.setEmailLinkMode("auto");
        when(users.findByEmailNormalized("creator@example.test")).thenReturn(activeUser("usr_1", "creator@example.test"));
        verifier.claims("subject-1", "Creator@Example.test", true, "Creator");

        assertEquals("/canvas", callback());

        ArgumentCaptor<ExternalAccountEntity> identity = ArgumentCaptor.forClass(ExternalAccountEntity.class);
        verify(accounts).insert(identity.capture());
        assertEquals("usr_1", identity.getValue().getUserId());
        assertEquals("Creator@Example.test", identity.getValue().getEmail());
        assertEquals("usr_1", sessions.lastCreatedFor);
        assertAudit("auth.oidc.autolink", "Creator@Example.test", "subject-1");
        verify(users, never()).insert(any());
    }

    // ---------- 基座 ----------

    private void assertAudit(String action, String email, String subject) {
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, ?>> metadata = ArgumentCaptor.forClass(Map.class);
        verify(audit).record(isNull(), eq(action), eq(CODE), eq("success"), metadata.capture());
        assertEquals(ISSUER, metadata.getValue().get("issuer"));
        assertEquals(subject, metadata.getValue().get("subject"));
        assertEquals(email, metadata.getValue().get("email"));
    }

    private String callback() {
        attempts.save(STATE, new OidcLoginAttempt(CODE, ISSUER, "nonce", "verifier",
                "https://app.example.test/api/backend/api/v1/auth/oidc/corp-idp/callback", "/canvas", null, Instant.now()),
                Duration.ofSeconds(600));
        return oidcCase.callback(CODE, new OidcCallbackRequestDTO("auth-code", STATE, null), STATE).redirectTo();
    }

    private static ProviderSecretCipher plaintextCipher() {
        return new ProviderSecretCipher() {
            public String encrypt(String plaintext) { return plaintext; }
            public String decrypt(String ciphertext) { return ciphertext; }
        };
    }

    private static UserEntity activeUser(String id, String email) {
        return new UserEntity(id, email, email, email, "active", "user", Instant.now(), Instant.now());
    }

    private static OidcProviderEntity provider() {
        OidcProviderEntity provider = new OidcProviderEntity();
        provider.setId("oidp_1");
        provider.setCode(CODE);
        provider.setDisplayName("Corp IdP");
        provider.setIssuer(ISSUER);
        provider.setClientId("zhiying-client");
        provider.setScopes("openid email profile");
        provider.setSigningAlgs("RS256");
        provider.setEmailLinkMode("manual");
        provider.setDefaultRole("user");
        provider.setEnabled(true);
        return provider;
    }

    private static final class FakeVerifier implements IdTokenVerifier {
        private OidcIdTokenClaims claims = new OidcIdTokenClaims("subject-1", null, null, null);

        void claims(String subject, String email, Boolean emailVerified, String name) {
            claims = new OidcIdTokenClaims(subject, email, emailVerified, name);
        }

        public OidcIdTokenClaims verify(String idToken, OidcIdTokenExpectations expectations) {
            return claims;
        }
    }

    /** CI 没有 Redis：与 OidcAuthControllerTest 同一套内存版事务存储（读后删）。 */
    private static final class InMemoryAttempts implements OidcLoginAttemptStore {
        private final Map<String, OidcLoginAttempt> attempts = new ConcurrentHashMap<>();

        public void save(String state, OidcLoginAttempt attempt, Duration ttl) { attempts.put(state, attempt); }

        public OidcLoginAttempt takeOnce(String state) { return attempts.remove(state); }
    }

    private static final class FakeSessions implements SessionTokenPort {
        private String lastCreatedFor;

        public TokenPair create(String userId) {
            lastCreatedFor = userId;
            return new TokenPair(userId, "access-for-" + userId, "refresh-for-" + userId, 900, 604800);
        }

        public TokenPair refresh(String refreshToken) { throw new UnsupportedOperationException(); }

        public void logout(String refreshToken) { }

        public void kickout(String userId) { }
    }
}
