package io.github.lnyocly.zhiying.trigger.http.identity;

import com.fasterxml.jackson.databind.ObjectMapper;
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
import io.github.lnyocly.zhiying.domain.identity.model.OidcProviderMetadata;
import io.github.lnyocly.zhiying.domain.identity.model.OidcTokenResponse;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUserInfo;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.cases.identity.oidc.OidcAccountLinking;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.cases.identity.oidc.OidcLoginCaseImpl;
import io.github.lnyocly.zhiying.trigger.http.support.ApiExceptionHandler;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup;

/**
 * Y6-PR1 登录/绑定流程（设计 §8 负向 1、2、9 与正向 happy path / link / account_not_linked / identity_taken）。
 * 真实 controller + 真实 OidcLoginCaseImpl；外部端口用测试替身（CI 没有 Redis，事务存储用内存版）。
 */
class OidcAuthControllerTest {

    private static final String CODE = "corp-idp";
    private static final String ISSUER = "https://idp.example.test";
    private static final String CLIENT_ID = "zhiying-client";
    private static final String REDIRECT_BASE = "https://app.example.test/api/backend";

    private final OidcProviderEntity provider = provider();
    private final Map<String, OidcProviderEntity> providersByCode = new ConcurrentHashMap<>();
    private final InMemoryAttemptStore attempts = new InMemoryAttemptStore();
    private final FakeExternalAccounts accounts = new FakeExternalAccounts();
    private final FakeProviderClient client = new FakeProviderClient();
    private final FakeIdTokenVerifier verifier = new FakeIdTokenVerifier();
    private final FakeUsers users = new FakeUsers();
    private final FakeSessions sessions = new FakeSessions();
    private final AuditLogCaseImpl audit = mock(AuditLogCaseImpl.class);
    private final CurrentUserPort currentUser = mock(CurrentUserPort.class);
    private final ProviderSecretCipher cipher = new ProviderSecretCipher() {
        public String encrypt(String plaintext) { return "enc:" + plaintext; }
        public String decrypt(String ciphertext) { return ciphertext == null ? null : ciphertext.substring(4); }
    };

    private MockMvc mvc;

    @BeforeEach
    void wire() {
        providersByCode.put(CODE, provider);
        users.put(new UserEntity("usr_1", "creator@example.test", "creator@example.test", "Creator",
                "active", "user", Instant.now(), Instant.now()));
        users.put(new UserEntity("usr_2", "other@example.test", "other@example.test", "Other",
                "active", "user", Instant.now(), Instant.now()));
        OidcLoginCaseImpl oidcCase = new OidcLoginCaseImpl(
                new FakeProviders(providersByCode), accounts, attempts, client, verifier, sessions,
                users, accountLinking(), cipher, audit, currentUser, REDIRECT_BASE, 120);
        mvc = standaloneSetup(new OidcAuthController(oidcCase, true, new ObjectMapper()))
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
    }

    private OidcAccountLinking accountLinking() {
        return new OidcAccountLinking(users, accounts, mock(CreditCaseImpl.class),
                mock(SubscriptionCaseImpl.class), audit);
    }

    @Test
    void providersExposeOnlyCodeAndDisplayName() throws Exception {
        MvcResult result = mvc.perform(get("/api/v1/auth/oidc/providers"))
                .andExpect(status().isOk())
                .andReturn();

        String body = result.getResponse().getContentAsString();
        assertTrue(body.contains("\"code\":\"corp-idp\""), body);
        assertTrue(body.contains("\"displayName\":\"Corp IdP\""), body);
        assertFalse(body.contains(ISSUER), body);
        assertFalse(body.contains(CLIENT_ID), body);
    }

    /** 浏览器顶层导航上的失败落回登录页，不给用户一张 JSON 错误页。 */
    @Test
    void authorizeUnknownProviderRedirectsToLoginError() throws Exception {
        mvc.perform(get("/api/v1/auth/oidc/no-such-idp/authorize"))
                .andExpect(status().isFound())
                .andExpect(redirectedUrl("/login?oidcError=oidc_provider_not_found"));
    }

    /** 用例 9：不合法 returnTo 在存储时回落 `/`。 */
    @Test
    void authorizeStoresSanitizedReturnTo() throws Exception {
        for (String hostile : new String[]{"//evil.com", "/a\\b", "/a\u0001b"}) {
            attempts.clear();
            mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/authorize").param("returnTo", hostile))
                    .andExpect(status().is3xxRedirection());
            assertEquals("/", attempts.onlyAttempt().returnTo(), hostile);
        }
    }

    @Test
    void authorizeSetsStateCookieAndRedirectsToIdp() throws Exception {
        MvcResult result = mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/authorize")
                        .param("returnTo", "/canvas"))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        String setCookie = result.getResponse().getHeader("Set-Cookie");
        assertTrue(setCookie.startsWith("zhiying_oidc_state="), setCookie);
        assertTrue(setCookie.contains("HttpOnly"), setCookie);
        assertTrue(setCookie.contains("SameSite=Lax"), setCookie);
        assertTrue(setCookie.contains("Path=/"), setCookie);
        assertTrue(setCookie.contains("Max-Age=600"), setCookie);
        assertTrue(result.getResponse().getHeader("Location").startsWith(ISSUER + "/authorize?"),
                result.getResponse().getHeader("Location"));
        assertTrue(result.getResponse().getHeader("Location").contains("code_challenge_method=S256"));
        assertEquals("/canvas", attempts.onlyAttempt().returnTo());
        assertEquals(43, attempts.onlyAttempt().codeVerifier().length());
    }

    /** 用例 1：state cookie 缺失 → 400，且事务记录已被消费（不可重试）。 */
    @Test
    void callbackWithoutStateCookieReturns400AndConsumesAttempt() throws Exception {
        String state = authorize();

        mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback").param("code", "auth-code").param("state", state))
                .andExpect(redirectedUrl("/login?oidcError=oidc_state_invalid"));

        assertNull(attempts.raw(state), "state 事务记录必须已被消费");
    }

    /** 用例 1：state cookie 不匹配 → 400，且事务记录已被消费。 */
    @Test
    void callbackWithMismatchedStateCookieReturns400AndConsumesAttempt() throws Exception {
        String state = authorize();

        mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", "different-state")))
                .andExpect(redirectedUrl("/login?oidcError=oidc_state_invalid"));

        assertNull(attempts.raw(state), "state 事务记录必须已被消费");
    }

    /** 用例 2：重放同一个 state → 400。 */
    @Test
    void replayingSameStateReturns400() throws Exception {
        String state = authorize();
        accounts.put(new ExternalAccountEntity("ext_1", provider.getId(), ISSUER, "subject-1", "usr_1",
                "creator@example.test", true, Instant.now(), null));

        mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(status().is3xxRedirection());

        mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(redirectedUrl("/login?oidcError=oidc_state_invalid"));
    }

    /** 正向：已关联身份完成 happy path，下发 zhiying_rt/zhiying_u，302 到 returnTo。 */
    @Test
    void linkedIdentityReceivesSessionAndReturnsToTarget() throws Exception {
        accounts.put(new ExternalAccountEntity("ext_1", provider.getId(), ISSUER, "subject-1", "usr_1",
                "old@example.test", false, Instant.now(), null));
        String state = authorize("/canvas?x=1");

        MvcResult result = mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        assertEquals("/canvas?x=1", result.getResponse().getHeader("Location"));
        List<String> cookies = result.getResponse().getHeaders("Set-Cookie");
        assertTrue(cookies.stream().anyMatch(cookie -> cookie.startsWith("zhiying_rt=refresh-for-usr_1")), cookies.toString());
        assertTrue(cookies.stream().anyMatch(cookie -> cookie.startsWith("zhiying_u=")), cookies.toString());
        assertEquals("creator@example.test", accounts.findByIssuerAndSubject(ISSUER, "subject-1").getEmail());
        assertTrue(accounts.findByIssuerAndSubject(ISSUER, "subject-1").isEmailVerified());
        assertNotNull(accounts.findByIssuerAndSubject(ISSUER, "subject-1").getLastLoginAt());
        assertEquals("usr_1", sessions.lastCreatedFor);
        // 事务记录里的 code_verifier 与 nonce 真的被送去换 token / 验签
        assertEquals(43, client.usedVerifiers.get(0).length());
        assertNotNull(verifier.lastExpectations.nonce());
    }

    /** 未关联：302 到 account_not_linked，不建号、不合并。 */
    @Test
    void unlinkedIdentityRedirectsToAccountNotLinked() throws Exception {
        String state = authorize();

        MvcResult result = mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        assertEquals("/login?oidcError=account_not_linked", result.getResponse().getHeader("Location"));
        assertNull(sessions.lastCreatedFor);
    }

    @Test
    void nonActiveAccountIsRejected() throws Exception {
        users.put(new UserEntity("usr_1", "creator@example.test", "creator@example.test", "Creator",
                "disabled", "user", Instant.now(), Instant.now()));
        accounts.put(new ExternalAccountEntity("ext_1", provider.getId(), ISSUER, "subject-1", "usr_1",
                "creator@example.test", true, Instant.now(), null));
        String state = authorize();

        mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(redirectedUrl("/login?oidcError=auth_forbidden"));
    }

    /** link 流程：只绑定，不改动当前会话，成功 302 到 /settings?linked=<code>。 */
    @Test
    void linkBindsIdentityWithoutIssuingSession() throws Exception {
        org.mockito.Mockito.when(currentUser.userId()).thenReturn("usr_1");
        String state = link();

        MvcResult result = mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        assertEquals("/settings?linked=corp-idp", result.getResponse().getHeader("Location"));
        assertEquals("usr_1", accounts.findByIssuerAndSubject(ISSUER, "subject-1").getUserId());
        assertNull(sessions.lastCreatedFor, "link 不允许改动当前会话");
    }

    /** link 流程：身份已被其他账号占用 → identity_taken。 */
    @Test
    void linkRejectsIdentityTakenByAnotherAccount() throws Exception {
        org.mockito.Mockito.when(currentUser.userId()).thenReturn("usr_1");
        accounts.put(new ExternalAccountEntity("ext_1", provider.getId(), ISSUER, "subject-1", "usr_2",
                "other@example.test", true, Instant.now(), null));
        String state = link();

        MvcResult result = mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        assertEquals("/login?oidcError=identity_taken", result.getResponse().getHeader("Location"));
        assertEquals("usr_2", accounts.findByIssuerAndSubject(ISSUER, "subject-1").getUserId());
    }

    /** link 流程：回调期间账号被停用 → 拒绝绑定并跳回 auth_forbidden。 */
    @Test
    void linkRejectsAccountDisabledBeforeCallback() throws Exception {
        org.mockito.Mockito.when(currentUser.userId()).thenReturn("usr_1");
        String state = link();
        users.put(new UserEntity("usr_1", "creator@example.test", "creator@example.test", "Creator",
                "disabled", "user", Instant.now(), Instant.now()));

        mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("code", "auth-code").param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(redirectedUrl("/login?oidcError=auth_forbidden"));
        assertNull(accounts.findByIssuerAndSubject(ISSUER, "subject-1"));
    }

    @Test
    void idpErrorRedirectsWithFixedEnumOnly() throws Exception {
        String state = authorize();

        MvcResult result = mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/callback")
                        .param("error", "access_denied")
                        .param("error_description", "<script>alert(1)</script>")
                        .param("state", state)
                        .cookie(new Cookie("zhiying_oidc_state", state)))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        assertEquals("/login?oidcError=idp_error", result.getResponse().getHeader("Location"));
    }

    private String authorize() throws Exception {
        return authorize("/canvas");
    }

    private String authorize(String returnTo) throws Exception {
        MvcResult result = mvc.perform(get("/api/v1/auth/oidc/" + CODE + "/authorize").param("returnTo", returnTo))
                .andExpect(status().is3xxRedirection())
                .andReturn();
        return stateCookie(result.getResponse());
    }

    private String link() throws Exception {
        MvcResult result = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/v1/auth/oidc/" + CODE + "/link"))
                .andExpect(status().isOk())
                .andReturn();
        return stateCookie(result.getResponse());
    }

    private static String stateCookie(MockHttpServletResponse response) {
        String setCookie = response.getHeader("Set-Cookie");
        assertNotNull(setCookie);
        String value = setCookie.substring("zhiying_oidc_state=".length());
        return value.substring(0, value.indexOf(';'));
    }

    private static OidcProviderEntity provider() {
        OidcProviderEntity provider = new OidcProviderEntity();
        provider.setId("oidp_1");
        provider.setCode(CODE);
        provider.setDisplayName("Corp IdP");
        provider.setIssuer(ISSUER);
        provider.setClientId(CLIENT_ID);
        provider.setClientSecretCipher("enc:secret");
        provider.setScopes("openid email profile");
        provider.setSigningAlgs("RS256");
        provider.setDefaultRole("user");
        provider.setEmailLinkMode("manual");
        provider.setEnabled(true);
        return provider;
    }

    private static final class FakeProviders implements OidcProviderRepository {
        private final Map<String, OidcProviderEntity> byCode;

        private FakeProviders(Map<String, OidcProviderEntity> byCode) {
            this.byCode = byCode;
        }

        public List<OidcProviderEntity> findAll() { return new ArrayList<>(byCode.values()); }
        public List<OidcProviderEntity> findEnabled() { return findAll(); }
        public OidcProviderEntity findById(String id) { return byCode.values().iterator().next(); }
        public OidcProviderEntity findByCode(String code) { return byCode.get(code); }
        public OidcProviderEntity findEnabledByCode(String code) { return byCode.get(code); }
        public int insert(OidcProviderEntity provider) { byCode.put(provider.getCode(), provider); return 1; }
        public int update(OidcProviderEntity provider) { byCode.put(provider.getCode(), provider); return 1; }
        public int deleteById(String id) { return 1; }
    }

    /** 内存版事务存储：CI 没有 Redis，按设计用替身（GETDEL 语义 = 读后删）。 */
    private static final class InMemoryAttemptStore implements OidcLoginAttemptStore {
        private final Map<String, OidcLoginAttempt> attempts = new ConcurrentHashMap<>();

        public void save(String state, OidcLoginAttempt attempt, Duration ttl) { attempts.put(state, attempt); }

        public OidcLoginAttempt takeOnce(String state) { return attempts.remove(state); }

        OidcLoginAttempt raw(String state) { return attempts.get(state); }

        OidcLoginAttempt onlyAttempt() { return attempts.values().iterator().next(); }

        void clear() { attempts.clear(); }
    }

    private static final class FakeExternalAccounts implements ExternalAccountRepository {
        private final Map<String, ExternalAccountEntity> rows = new LinkedHashMap<>();

        void put(ExternalAccountEntity account) { rows.put(account.getIssuer() + "|" + account.getSubject(), account); }

        public ExternalAccountEntity findByIssuerAndSubject(String issuer, String subject) {
            return rows.get(issuer + "|" + subject);
        }

        public ExternalAccountEntity findByUserIdAndIssuer(String userId, String issuer) {
            return rows.values().stream()
                    .filter(row -> row.getUserId().equals(userId) && row.getIssuer().equals(issuer))
                    .findFirst().orElse(null);
        }

        public List<ExternalAccountEntity> findByUserId(String userId) {
            return rows.values().stream().filter(row -> row.getUserId().equals(userId)).toList();
        }

        public long countByUserIdAndIssuerNot(String userId, String issuer) {
            return rows.values().stream()
                    .filter(row -> row.getUserId().equals(userId) && !row.getIssuer().equals(issuer))
                    .count();
        }

        public long countByProviderId(String providerId) {
            return rows.values().stream().filter(row -> row.getProviderId().equals(providerId)).count();
        }

        public int insert(ExternalAccountEntity account) {
            put(account);
            return 1;
        }

        public int updateObservation(String id, String email, boolean emailVerified, Instant lastLoginAt) {
            rows.values().stream().filter(row -> row.getId().equals(id)).forEach(row -> {
                row.setEmail(email);
                row.setEmailVerified(emailVerified);
                row.setLastLoginAt(lastLoginAt);
            });
            return 1;
        }

        public int deleteById(String id) {
            return rows.values().removeIf(row -> row.getId().equals(id)) ? 1 : 0;
        }
    }

    private static final class FakeProviderClient implements OidcProviderClient {
        private final List<String> usedVerifiers = new ArrayList<>();

        public OidcProviderMetadata metadata(String issuer) {
            return new OidcProviderMetadata(issuer, issuer + "/authorize", issuer + "/token",
                    issuer + "/jwks", issuer + "/userinfo", List.of("RS256"));
        }

        public OidcTokenResponse exchangeCode(String issuer, String clientId, String clientSecret,
                                              String code, String redirectUri, String codeVerifier) {
            usedVerifiers.add(codeVerifier);
            return new OidcTokenResponse("id-token", "idp-access-token");
        }

        public OidcUserInfo userInfo(String issuer, String accessToken) {
            return new OidcUserInfo("subject-1", "creator@example.test", true, "Creator");
        }

        public void invalidate(String issuer) { }
    }

    private static final class FakeIdTokenVerifier implements IdTokenVerifier {
        private OidcIdTokenExpectations lastExpectations;

        public OidcIdTokenClaims verify(String idToken, OidcIdTokenExpectations expectations) {
            lastExpectations = expectations;
            return new OidcIdTokenClaims("subject-1", "creator@example.test", true, "Creator");
        }
    }

    private static final class FakeUsers implements UserRepository {
        private final Map<String, UserEntity> users = new HashMap<>();

        void put(UserEntity user) { users.put(user.getId(), user); }

        public UserEntity findById(String id) { return users.get(id); }
        public UserEntity findByEmailNormalized(String emailNormalized) {
            return users.values().stream()
                    .filter(user -> user.getEmailNormalized().equals(emailNormalized))
                    .findFirst().orElse(null);
        }
        public String findRoleById(String id) { return users.containsKey(id) ? users.get(id).getRole() : null; }
        public List<String> listActiveIds() { return List.of(); }
        public List<UserEntity> findAll() { return new ArrayList<>(users.values()); }
        public int insert(UserEntity user) { users.put(user.getId(), user); return 1; }
        public int updateStatus(String id, String status, Instant updatedAt) { return 1; }
        public int updateRole(String id, String role, Instant updatedAt) { return 1; }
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
