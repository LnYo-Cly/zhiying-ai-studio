package io.github.lnyocly.zhiying.cases.identity;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.AuthSessionResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.EmailVerificationSentResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.LoginRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.RegisterRequestDTO;
import io.github.lnyocly.zhiying.domain.identity.model.entity.EmailVerificationEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserCredentialEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.EmailVerificationMailPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.PasswordHasher;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.SessionTokenPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.EmailVerificationRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserCredentialRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.cases.identity.oidc.SsoEnforcement;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;

class AuthServiceTest {

    private final InMemoryUsers users = new InMemoryUsers();
    private final InMemoryCredentials credentials = new InMemoryCredentials();
    private final InMemoryVerifications verifications = new InMemoryVerifications();
    private final InMemoryPasswordResets resets = new InMemoryPasswordResets();
    private final FakeTokens tokens = new FakeTokens();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private final FakeMailer mailer = new FakeMailer();
    private final FakeResetMailer resetMailer = new FakeResetMailer();
    private final Map<String, Boolean> flags = new HashMap<>();
    private final List<AuditLogEntity> audits = new ArrayList<>();
    private final FakeProviders providers = new FakeProviders();
    private AuthCaseImpl service;

    @BeforeEach
    void setUp() {
        service = new AuthCaseImpl(
                users,
                credentials,
                verifications,
                passwordHasher(),
                tokens,
                currentUser,
                mailer,
                featureFlags(),
                audit(),
                new SsoEnforcement(providers),
                null,
                null,
                1800,
                resets,
                resetMailer,
                1800
        );
    }

    @Test
    void registersPendingUserAndSendsVerificationEmail() {
        EmailVerificationSentResponseDTO response = service.register(register("Creator@Example.com", "知影创作者"));
        UserEntity user = users.findByEmailNormalized("creator@example.com");

        assertEquals("email-verification-sent.v1", response.schemaVersion());
        assertEquals("Creator@Example.com", response.email());
        assertEquals(1800, response.expiresInSeconds());
        assertEquals("pending_email", user.getStatus());
        assertNotEquals("minimum-10-chars", credentials.findByUserId(user.getId()).getPasswordHash());
        assertTrue(credentials.findByUserId(user.getId()).getPasswordHash().startsWith("$2"));
        assertEquals("Creator@Example.com", mailer.lastTo);
        assertEquals("知影创作者", mailer.lastDisplayName);
        assertNotNull(mailer.lastToken);
    }

    @Test
    void rejectsDuplicateEmail() {
        service.register(register("creator@example.com", "A"));

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.register(register("CREATOR@example.com", "B")));

        assertEquals(HttpStatus.CONFLICT, problem.status());
        assertEquals("auth_email_taken", problem.code());
    }

    @Test
    void registrationKillSwitchBlocksRegister() {
        flags.put(FeatureFlagCaseImpl.REGISTRATION, false);

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.register(register("creator@example.com", "A")));

        assertEquals(HttpStatus.LOCKED, problem.status());
        assertEquals("registration_disabled", problem.code());
    }

    @Test
    void rejectsLoginBeforeEmailVerification() {
        service.register(register("creator@example.com", "A"));

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.login(new LoginRequestDTO("creator@example.com", "minimum-10-chars")));

        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals("auth_email_unverified", problem.code());
    }

    @Test
    void verifyEmailIssuesSessionAndActivatesUser() {
        service.register(register("creator@example.com", "A"));

        AuthSessionResponseDTO response = service.verifyEmail(mailer.lastToken);

        assertEquals("auth-session.v1", response.schemaVersion());
        assertEquals("Bearer", response.tokenType());
        assertEquals("active", users.findById(response.user().userId()).getStatus());
        assertNotNull(response.accessToken());
        assertNotNull(response.refreshToken());
    }

    @Test
    void rejectsWrongPassword() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.login(new LoginRequestDTO("creator@example.com", "wrong-password")));

        assertEquals(HttpStatus.UNAUTHORIZED, problem.status());
        assertEquals("auth_invalid_credentials", problem.code());
    }

    @Test
    void loginKillSwitchBlocksPasswordLogin() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        flags.put(FeatureFlagCaseImpl.AUTH_LOGIN, false);

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.login(new LoginRequestDTO("creator@example.com", "minimum-10-chars")));

        assertEquals(HttpStatus.LOCKED, problem.status());
        assertEquals("auth_login_disabled", problem.code());
    }

    @Test
    void refreshIssuesNewAccessToken() {
        service.register(register("creator@example.com", "A"));
        AuthSessionResponseDTO verified = service.verifyEmail(mailer.lastToken);

        AuthSessionResponseDTO refreshed = service.refresh(verified.refreshToken());

        assertEquals(verified.user().userId(), refreshed.user().userId());
        assertNotEquals(verified.accessToken(), refreshed.accessToken());
    }

    @Test
    void logoutRevokesAccessAndSubmittedRefresh() {
        service.register(register("creator@example.com", "A"));
        AuthSessionResponseDTO verified = service.verifyEmail(mailer.lastToken);

        service.logout(verified.refreshToken());

        assertTrue(tokens.loggedOut);
        assertEquals(verified.refreshToken(), tokens.deletedRefreshToken);
    }

    @Test
    void logoutWithoutRefreshTokenStillRevokesAccessSession() {
        // 无 rt 的登出也必须委托 tokens.logout 撤 access 会话（修复前被 refreshToken!=null 门挡住）
        service.logout(null);

        assertTrue(tokens.loggedOut);
        assertNull(tokens.deletedRefreshToken);
    }

    @Test
    void meReturnsCurrentUser() {
        service.register(register("creator@example.com", "A"));
        AuthSessionResponseDTO verified = service.verifyEmail(mailer.lastToken);
        currentUser.userId = verified.user().userId();

        assertEquals(verified.user().userId(), service.me().userId());
    }

    @Test
    void forgotPasswordSendsOnlyWhenEmailExistsAndNeverLeaksExistence() {
        var unknown = service.forgotPassword("ghost@example.com");
        assertEquals("ghost@example.com", unknown.email());
        assertEquals(1800, unknown.expiresInSeconds());
        assertEquals(null, resetMailer.lastToken);

        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        var known = service.forgotPassword("CREATOR@example.com");
        assertEquals("CREATOR@example.com", known.email());
        assertNotNull(resetMailer.lastToken);
        assertEquals("creator@example.com", resetMailer.lastTo.toLowerCase());
    }

    @Test
    void resetPasswordUpdatesHashAndRejectsReuse() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        service.forgotPassword("creator@example.com");
        String token = resetMailer.lastToken;

        assertTrue(service.resetPassword(token, "brand-new-password-ok").ok());
        service.login(new LoginRequestDTO("creator@example.com", "brand-new-password-ok"));

        ApiProblem reuse = assertThrows(ApiProblem.class,
                () -> service.resetPassword(token, "another-password-xx"));
        assertEquals(HttpStatus.UNAUTHORIZED, reuse.status());
        assertEquals("auth_password_reset_invalid", reuse.code());
    }

    /** 设计 §4.4 第 1 条：无凭证行的用户（OIDC 建号形态）必须能凭邮箱所有权设置第一个密码。 */
    @Test
    void resetPasswordSetsFirstPasswordForUserWithoutCredential() {
        UserEntity oidcUser = new UserEntity("usr_oidc", "oidc@example.com", "oidc@example.com", "Oidc",
                "active", "user", Instant.now(), Instant.now());
        users.insert(oidcUser);
        resets.insert(new PasswordResetTokenEntity("rst_oidc", "usr_oidc", sha256("first-password-token"),
                Instant.now().plusSeconds(600), null, Instant.now()));

        assertTrue(service.resetPassword("first-password-token", "first-password-ok").ok());
        assertNotNull(credentials.findByUserId("usr_oidc"));
        service.login(new LoginRequestDTO("oidc@example.com", "first-password-ok"));
    }

    /** 有凭证行的用户行为不变：原地更新哈希，不新增行。 */
    @Test
    void resetPasswordStillUpdatesExistingCredential() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        service.forgotPassword("creator@example.com");
        String previousHash = credentials.findByUserId(users.findByEmailNormalized("creator@example.com").getId())
                .getPasswordHash();

        assertTrue(service.resetPassword(resetMailer.lastToken, "brand-new-password-ok").ok());
        String currentHash = credentials.findByUserId(users.findByEmailNormalized("creator@example.com").getId())
                .getPasswordHash();

        assertNotEquals(previousHash, currentHash);
        service.login(new LoginRequestDTO("creator@example.com", "brand-new-password-ok"));
    }

    /** 设计 §5.3：强制 SSO 域的邮箱走密码登录 → 403 auth_sso_required。 */
    @Test
    void loginFromEnforcedDomainReturnsAuthSsoRequired() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        providers.enforce("corp", "example.com", true);

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.login(new LoginRequestDTO("creator@example.com", "minimum-10-chars")));

        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals("auth_sso_required", problem.code());
    }

    /** 设计 §5.3：强制 SSO 域的邮箱注册 → 403 auth_sso_required。 */
    @Test
    void registerFromEnforcedDomainReturnsAuthSsoRequired() {
        providers.enforce("corp", "example.com", true);

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.register(register("creator@example.com", "A")));

        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals("auth_sso_required", problem.code());
        assertNull(users.findByEmailNormalized("creator@example.com"));
    }

    /** 设计 §5.3：忘记密码命中强制域时不发信，且响应形状与未命中完全一致。 */
    @Test
    void forgotPasswordFromEnforcedDomainDoesNotSendMailAndShapesMatch() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        providers.enforce("corp", "example.com", true);

        var enforced = service.forgotPassword("creator@example.com");

        assertNull(resetMailer.lastToken);
        assertEquals("creator@example.com", enforced.email());
        assertEquals(1800, enforced.expiresInSeconds());

        providers.clear();
        var normal = service.forgotPassword("creator@example.com");
        assertEquals(normal.email(), enforced.email());
        assertEquals(normal.expiresInSeconds(), enforced.expiresInSeconds());
    }

    /** 裁决 #13：强制 SSO 域内禁止「用重置邮件设密码」，且凭证保持不变。 */
    @Test
    void resetPasswordFromEnforcedDomainReturns403AndKeepsCredential() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        service.forgotPassword("creator@example.com");
        String token = resetMailer.lastToken;
        String userId = users.findByEmailNormalized("creator@example.com").getId();
        String before = credentials.findByUserId(userId).getPasswordHash();
        providers.enforce("corp", "example.com", true);

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.resetPassword(token, "brand-new-password-ok"));

        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals("auth_sso_required", problem.code());
        assertEquals(before, credentials.findByUserId(userId).getPasswordHash());
    }

    /** 实现补充：停用的提供方不能强制任何域，否则停用它就会把该域用户全部锁在门外。 */
    @Test
    void disabledProviderNoLongerEnforces() {
        providers.enforce("corp", "example.com", false);
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);

        AuthSessionResponseDTO session = service.login(new LoginRequestDTO("creator@example.com", "minimum-10-chars"));

        assertNotNull(session.accessToken());
    }

    @Test
    void resetPasswordRevokesAllPendingTokensAndKicksActiveSessions() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        String userId = users.findByEmailNormalized("creator@example.com").getId();

        service.forgotPassword("creator@example.com");
        String firstToken = resetMailer.lastToken;
        service.forgotPassword("creator@example.com");
        String secondToken = resetMailer.lastToken;

        assertTrue(service.resetPassword(secondToken, "brand-new-password-ok").ok());
        assertEquals(List.of(userId), tokens.kickedUserIds);

        // 先前签发的另一枚重置 token 也被一并吊销，不能再改密
        ApiProblem revoked = assertThrows(ApiProblem.class,
                () -> service.resetPassword(firstToken, "hijacked-password-ok"));
        assertEquals(HttpStatus.UNAUTHORIZED, revoked.status());
        assertEquals("auth_password_reset_invalid", revoked.code());
    }

    @Test
    void resetPasswordRejectsConcurrentCasLossWithoutChangingPassword() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        String userId = users.findByEmailNormalized("creator@example.com").getId();
        String beforeHash = credentials.findByUserId(userId).getPasswordHash();
        service.forgotPassword("creator@example.com");
        String token = resetMailer.lastToken;

        resets.failNextMarkUsed = true;
        ApiProblem lostCas = assertThrows(ApiProblem.class,
                () -> service.resetPassword(token, "raced-new-password-ok"));

        assertEquals(HttpStatus.UNAUTHORIZED, lostCas.status());
        assertEquals("auth_password_reset_invalid", lostCas.code());
        assertEquals(beforeHash, credentials.findByUserId(userId).getPasswordHash());
        assertTrue(tokens.kickedUserIds.isEmpty());
    }

    @Test
    void disabledUserCannotVerifyEmailResetPasswordOrReceiveResetMail() {
        service.register(register("banned@example.com", "B"));
        String verifyToken = mailer.lastToken;
        UserEntity user = users.findByEmailNormalized("banned@example.com");
        users.updateStatus(user.getId(), "disabled", Instant.now());

        // 禁用账号点旧邮箱验证链接不得被重新激活
        ApiProblem verifyBlocked = assertThrows(ApiProblem.class, () -> service.verifyEmail(verifyToken));
        assertEquals(HttpStatus.FORBIDDEN, verifyBlocked.status());
        assertEquals("auth_forbidden", verifyBlocked.code());
        assertEquals("disabled", users.findById(user.getId()).getStatus());

        // 禁用账号发起密码找回：静默不发信，响应形状不变
        var sent = service.forgotPassword("banned@example.com");
        assertEquals("banned@example.com", sent.email());
        assertNull(resetMailer.lastToken);

        // 已有历史重置 token 在账号被禁用后亦不得生效
        resets.insert(new PasswordResetTokenEntity("rst_banned", user.getId(), sha256("pre-ban-token"),
                Instant.now().plusSeconds(600), null, Instant.now()));
        ApiProblem resetBlocked = assertThrows(ApiProblem.class,
                () -> service.resetPassword("pre-ban-token", "brand-new-password-ok"));
        assertEquals(HttpStatus.FORBIDDEN, resetBlocked.status());
        assertEquals("auth_forbidden", resetBlocked.code());
    }

    @Test
    void refreshForDisabledUserRevokesFreshlyMintedSessionAndToken() {
        service.register(register("creator@example.com", "A"));
        AuthSessionResponseDTO session = service.verifyEmail(mailer.lastToken);
        String userId = session.user().userId();
        users.updateStatus(userId, "disabled", Instant.now());

        ApiProblem err = assertThrows(ApiProblem.class, () -> service.refresh(session.refreshToken()));
        assertEquals(HttpStatus.UNAUTHORIZED, err.status());
        assertEquals("auth_token_invalid", err.code());
        assertTrue(tokens.loggedOut);
        assertNotNull(tokens.deletedRefreshToken);
        assertEquals(List.of(userId), tokens.kickedUserIds);
    }

    @Test
    void forgotPasswordDoesNotHoldTransactionAcrossSmtpSend() throws NoSuchMethodException {
        assertNull(AuthCaseImpl.class
                .getMethod("forgotPassword", String.class)
                .getAnnotation(org.springframework.transaction.annotation.Transactional.class));
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        resetMailer.failNext = true;

        var response = service.forgotPassword("creator@example.com");
        assertEquals("creator@example.com", response.email());
        assertTrue(audits.stream().anyMatch(a -> "auth.forgot_password".equals(a.getAction()) && "mail_failed".equals(a.getResult())));
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }

    private PasswordHasher passwordHasher() {
        BCryptPasswordEncoder delegate = new BCryptPasswordEncoder();
        return new PasswordHasher() {
            @Override
            public String encode(CharSequence rawPassword) {
                return delegate.encode(rawPassword);
            }

            @Override
            public boolean matches(CharSequence rawPassword, String encodedPassword) {
                return delegate.matches(rawPassword, encodedPassword);
            }
        };
    }

    private RegisterRequestDTO register(String email, String displayName) {
        return new RegisterRequestDTO(email, "minimum-10-chars", displayName);
    }

    private FeatureFlagCaseImpl featureFlags() {
        FeatureFlagRepository repo = new FeatureFlagRepository() {
            @Override
            public Boolean findOverride(String key) { return flags.get(key); }
            @Override
            public FeatureFlagEntity findByKey(String key) { return null; }
            @Override
            public List<FeatureFlagEntity> listAll() { return List.of(); }
            @Override
            public void upsert(String key, boolean enabled, String updatedBy, Instant now) { }
        };
        return new FeatureFlagCaseImpl(repo, true, true, true, true);
    }

    /** 只为 SsoEnforcement 提供提供方列表；`enforce_for_domains` 与 enabled 由用例设置。 */
    private static final class FakeProviders implements OidcProviderRepository {
        private final Map<String, OidcProviderEntity> byId = new HashMap<>();

        void enforce(String code, String domains, boolean enabled) {
            OidcProviderEntity provider = new OidcProviderEntity();
            provider.setId("oidp_" + code);
            provider.setCode(code);
            provider.setEnforceForDomains(domains);
            provider.setEnabled(enabled);
            byId.put(provider.getId(), provider);
        }

        void clear() {
            byId.clear();
        }

        public List<OidcProviderEntity> findAll() {
            return new ArrayList<>(byId.values());
        }

        public List<OidcProviderEntity> findEnabled() {
            return byId.values().stream().filter(OidcProviderEntity::isEnabled).toList();
        }

        public OidcProviderEntity findById(String id) {
            return byId.get(id);
        }

        public OidcProviderEntity findByCode(String code) {
            return byId.get("oidp_" + code);
        }

        public OidcProviderEntity findEnabledByCode(String code) {
            OidcProviderEntity provider = findByCode(code);
            return provider != null && provider.isEnabled() ? provider : null;
        }

        public int insert(OidcProviderEntity provider) {
            byId.put(provider.getId(), provider);
            return 1;
        }

        public int update(OidcProviderEntity provider) {
            byId.put(provider.getId(), provider);
            return 1;
        }

        public int deleteById(String id) {
            return byId.remove(id) == null ? 0 : 1;
        }
    }

    private AuditLogCaseImpl audit() {
        AuditLogRepository repo = new AuditLogRepository() {
            @Override
            public void insert(AuditLogEntity log) { audits.add(log); }
            @Override
            public List<AuditLogEntity> list(String q, String actionPrefix, Instant from, Instant to, int limit, int offset) { return List.of(); }
            @Override
            public long count(String q, String actionPrefix, Instant from, Instant to) { return 0; }
        };
        return new AuditLogCaseImpl(repo, new ObjectMapper(), new SimpleMeterRegistry(), () -> null);
    }

    private static class InMemoryUsers implements UserRepository {
        private final Map<String, UserEntity> byId = new HashMap<>();
        private final Map<String, UserEntity> byEmail = new HashMap<>();

        @Override
        public UserEntity findById(String id) {
            return byId.get(id);
        }

        @Override
        public UserEntity findByEmailNormalized(String emailNormalized) {
            return byEmail.get(emailNormalized);
        }

        @Override
        public int insert(UserEntity user) {
            byId.put(user.getId(), user);
            byEmail.put(user.getEmailNormalized(), user);
            return 1;
        }

        @Override
        public String findRoleById(String id) {
            UserEntity user = byId.get(id);
            return user == null ? null : user.getRole();
        }

        @Override
        public java.util.List<String> listActiveIds() {
            return byId.values().stream()
                    .filter(u -> "active".equals(u.getStatus()))
                    .map(UserEntity::getId)
                    .toList();
        }

        @Override
        public java.util.List<UserEntity> findAll() {
            return new java.util.ArrayList<>(byId.values());
        }

        @Override
        public int updateStatus(String id, String status, Instant updatedAt) {
            UserEntity user = byId.get(id);
            user.setStatus(status);
            user.setUpdatedAt(updatedAt);
            return 1;
        }

        @Override
        public int updateRole(String id, String role, Instant updatedAt) {
            UserEntity user = byId.get(id);
            user.setRole(role);
            user.setUpdatedAt(updatedAt);
            return 1;
        }
    }

    private static class InMemoryCredentials implements UserCredentialRepository {
        private final Map<String, UserCredentialEntity> byUserId = new HashMap<>();

        @Override
        public UserCredentialEntity findByUserId(String userId) {
            return byUserId.get(userId);
        }

        @Override
        public int insert(UserCredentialEntity credential) {
            byUserId.put(credential.getUserId(), credential);
            return 1;
        }

        @Override
        public int updatePasswordHash(String userId, String passwordHash, Instant updatedAt) {
            UserCredentialEntity existing = byUserId.get(userId);
            if (existing == null) {
                return 0;
            }
            byUserId.put(userId, new UserCredentialEntity(userId, passwordHash, updatedAt));
            return 1;
        }
    }

    private static class InMemoryPasswordResets implements io.github.lnyocly.zhiying.domain.identity.adapter.repository.PasswordResetTokenRepository {
        private final Map<String, io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity> byHash = new HashMap<>();
        private boolean failNextMarkUsed;

        @Override
        public io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity findValid(String tokenHash, Instant now) {
            var token = byHash.get(tokenHash);
            if (token == null || token.getUsedAt() != null || !token.getExpiresAt().isAfter(now)) {
                return null;
            }
            return token;
        }

        @Override
        public int insert(io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity token) {
            byHash.put(token.getTokenHash(), token);
            return 1;
        }

        @Override
        public int markUsed(String id, Instant usedAt) {
            if (failNextMarkUsed) {
                failNextMarkUsed = false;
                return 0;
            }
            var found = byHash.values().stream()
                    .filter(token -> token.getId().equals(id) && token.getUsedAt() == null)
                    .findFirst();
            if (found.isEmpty()) {
                return 0;
            }
            found.get().setUsedAt(usedAt);
            return 1;
        }

        @Override
        public int revokeAllByUser(String userId, Instant usedAt) {
            int count = 0;
            for (var token : byHash.values()) {
                if (userId.equals(token.getUserId()) && token.getUsedAt() == null) {
                    token.setUsedAt(usedAt);
                    count++;
                }
            }
            return count;
        }
    }

    private static class InMemoryVerifications implements EmailVerificationRepository {
        private final Map<String, EmailVerificationEntity> byHash = new HashMap<>();

        @Override
        public EmailVerificationEntity findValid(String tokenHash, Instant now) {
            EmailVerificationEntity verification = byHash.get(tokenHash);
            if (verification == null || verification.getUsedAt() != null || !verification.getExpiresAt().isAfter(now)) {
                return null;
            }
            return verification;
        }

        @Override
        public int insert(EmailVerificationEntity verification) {
            byHash.put(verification.getTokenHash(), verification);
            return 1;
        }

        @Override
        public int markUsed(String id, Instant usedAt) {
            byHash.values().stream()
                    .filter(verification -> verification.getId().equals(id))
                    .findFirst()
                    .ifPresent(verification -> verification.setUsedAt(usedAt));
            return 1;
        }
    }

    private static class FakeTokens implements SessionTokenPort {
        private int sequence;
        private String lastUserId;
        private boolean loggedOut;
        private String deletedRefreshToken;
        private final List<String> kickedUserIds = new ArrayList<>();

        @Override
        public SessionTokenPort.TokenPair create(String userId) {
            lastUserId = userId;
            sequence++;
            return new SessionTokenPort.TokenPair(userId, "access-" + sequence, "refresh-" + sequence, 900, 604800);
        }

        @Override
        public SessionTokenPort.TokenPair refresh(String refreshToken) {
            return create(lastUserId);
        }

        @Override
        public void logout(String refreshToken) {
            loggedOut = true;
            deletedRefreshToken = refreshToken;
        }

        @Override
        public void kickout(String userId) {
            kickedUserIds.add(userId);
        }
    }

    private static class FakeCurrentUser implements CurrentUserPort {
        private String userId;

        @Override
        public String userId() {
            return userId;
        }
    }

    private static class FakeMailer implements EmailVerificationMailPort {
        private String lastTo;
        private String lastDisplayName;
        private String lastToken;

        @Override
        public void send(String to, String displayName, String token, long expiresInSeconds) {
            lastTo = to;
            lastDisplayName = displayName;
            lastToken = token;
        }
    }

    private static class FakeResetMailer implements io.github.lnyocly.zhiying.domain.identity.adapter.port.PasswordResetMailPort {
        private String lastTo;
        private String lastToken;
        private boolean failNext;

        @Override
        public void send(String to, String displayName, String token, long expiresInSeconds) {
            if (failNext) {
                failNext = false;
                throw new IllegalStateException("smtp timeout");
            }
            lastTo = to;
            lastToken = token;
        }
    }
}
