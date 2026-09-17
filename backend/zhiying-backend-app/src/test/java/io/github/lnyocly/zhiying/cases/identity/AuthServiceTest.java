package io.github.lnyocly.zhiying.cases.identity;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.AuthSessionResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.EmailVerificationSentResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.LoginRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.RegisterRequestDTO;
import io.github.lnyocly.zhiying.domain.identity.model.entity.EmailVerificationEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserCredentialEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.EmailVerificationMailPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.PasswordHasher;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.SessionTokenPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.EmailVerificationRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserCredentialRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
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
            byHash.values().stream()
                    .filter(token -> token.getId().equals(id))
                    .findFirst()
                    .ifPresent(token -> token.setUsedAt(usedAt));
            return 1;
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

        @Override
        public SessionTokenPort.TokenPair create(String userId) {
            lastUserId = userId;
            sequence++;
            return new SessionTokenPort.TokenPair(userId, "access-" + sequence, "refresh-" + userId, 900, 604800);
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
            // unused in auth unit tests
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

        @Override
        public void send(String to, String displayName, String token, long expiresInSeconds) {
            lastTo = to;
            lastToken = token;
        }
    }
}
