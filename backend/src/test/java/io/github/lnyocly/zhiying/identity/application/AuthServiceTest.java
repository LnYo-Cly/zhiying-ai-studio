package io.github.lnyocly.zhiying.identity.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import io.github.lnyocly.zhiying.common.security.SessionTokenService;
import io.github.lnyocly.zhiying.identity.api.AuthSessionResponse;
import io.github.lnyocly.zhiying.identity.api.EmailVerificationSentResponse;
import io.github.lnyocly.zhiying.identity.api.LoginRequest;
import io.github.lnyocly.zhiying.identity.api.RegisterRequest;
import io.github.lnyocly.zhiying.identity.persistence.EmailVerificationEntity;
import io.github.lnyocly.zhiying.identity.persistence.EmailVerificationMapper;
import io.github.lnyocly.zhiying.identity.persistence.UserCredentialEntity;
import io.github.lnyocly.zhiying.identity.persistence.UserCredentialMapper;
import io.github.lnyocly.zhiying.identity.persistence.UserEntity;
import io.github.lnyocly.zhiying.identity.persistence.UserMapper;
import io.github.lnyocly.zhiying.ops.application.AuditLogService;
import io.github.lnyocly.zhiying.ops.application.FeatureFlagService;
import io.github.lnyocly.zhiying.ops.persistence.AuditLogEntity;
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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;

class AuthServiceTest {

    private final InMemoryUsers users = new InMemoryUsers();
    private final InMemoryCredentials credentials = new InMemoryCredentials();
    private final InMemoryVerifications verifications = new InMemoryVerifications();
    private final FakeTokens tokens = new FakeTokens();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private final FakeMailer mailer = new FakeMailer();
    private final Map<String, Boolean> flags = new HashMap<>();
    private final List<AuditLogEntity> audits = new ArrayList<>();
    private AuthService service;

    @BeforeEach
    void setUp() {
        service = new AuthService(
                users,
                credentials,
                verifications,
                new BCryptPasswordEncoder(),
                tokens,
                currentUser,
                mailer,
                featureFlags(),
                audit(),
                null,
                null,
                1800
        );
    }

    @Test
    void registersPendingUserAndSendsVerificationEmail() {
        EmailVerificationSentResponse response = service.register(register("Creator@Example.com", "知影创作者"));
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
        flags.put(FeatureFlagService.REGISTRATION, false);

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.register(register("creator@example.com", "A")));

        assertEquals(HttpStatus.LOCKED, problem.status());
        assertEquals("registration_disabled", problem.code());
    }

    @Test
    void rejectsLoginBeforeEmailVerification() {
        service.register(register("creator@example.com", "A"));

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.login(new LoginRequest("creator@example.com", "minimum-10-chars")));

        assertEquals(HttpStatus.FORBIDDEN, problem.status());
        assertEquals("auth_email_unverified", problem.code());
    }

    @Test
    void verifyEmailIssuesSessionAndActivatesUser() {
        service.register(register("creator@example.com", "A"));

        AuthSessionResponse response = service.verifyEmail(mailer.lastToken);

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
                () -> service.login(new LoginRequest("creator@example.com", "wrong-password")));

        assertEquals(HttpStatus.UNAUTHORIZED, problem.status());
        assertEquals("auth_invalid_credentials", problem.code());
    }

    @Test
    void loginKillSwitchBlocksPasswordLogin() {
        service.register(register("creator@example.com", "A"));
        service.verifyEmail(mailer.lastToken);
        flags.put(FeatureFlagService.AUTH_LOGIN, false);

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.login(new LoginRequest("creator@example.com", "minimum-10-chars")));

        assertEquals(HttpStatus.LOCKED, problem.status());
        assertEquals("auth_login_disabled", problem.code());
    }

    @Test
    void refreshIssuesNewAccessToken() {
        service.register(register("creator@example.com", "A"));
        AuthSessionResponse verified = service.verifyEmail(mailer.lastToken);

        AuthSessionResponse refreshed = service.refresh(verified.refreshToken());

        assertEquals(verified.user().userId(), refreshed.user().userId());
        assertNotEquals(verified.accessToken(), refreshed.accessToken());
    }

    @Test
    void logoutRevokesAccessAndSubmittedRefresh() {
        service.register(register("creator@example.com", "A"));
        AuthSessionResponse verified = service.verifyEmail(mailer.lastToken);

        service.logout(verified.refreshToken());

        assertTrue(tokens.loggedOut);
        assertEquals(verified.refreshToken(), tokens.deletedRefreshToken);
    }

    @Test
    void meReturnsCurrentUser() {
        service.register(register("creator@example.com", "A"));
        AuthSessionResponse verified = service.verifyEmail(mailer.lastToken);
        currentUser.userId = verified.user().userId();

        assertEquals(verified.user().userId(), service.me().userId());
    }

    private RegisterRequest register(String email, String displayName) {
        return new RegisterRequest(email, "minimum-10-chars", displayName);
    }

    private FeatureFlagService featureFlags() {
        return new FeatureFlagService(flags::get, true, true, true, true);
    }

    private AuditLogService audit() {
        return new AuditLogService(log -> {
            audits.add(log);
            return 1;
        }, new ObjectMapper(), new SimpleMeterRegistry());
    }

    private static class InMemoryUsers implements UserMapper {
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
        public int updateStatus(String id, String status, Instant updatedAt) {
            UserEntity user = byId.get(id);
            user.setStatus(status);
            user.setUpdatedAt(updatedAt);
            return 1;
        }
    }

    private static class InMemoryCredentials implements UserCredentialMapper {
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
    }

    private static class InMemoryVerifications implements EmailVerificationMapper {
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

    private static class FakeTokens extends SessionTokenService {
        private int sequence;
        private String lastUserId;
        private boolean loggedOut;
        private String deletedRefreshToken;

        private FakeTokens() {
            super(604800);
        }

        @Override
        public TokenPair create(String userId) {
            lastUserId = userId;
            sequence++;
            return new TokenPair(userId, "access-" + sequence, "refresh-" + userId, 900, 604800);
        }

        @Override
        public TokenPair refresh(String refreshToken) {
            return create(lastUserId);
        }

        @Override
        public void logout(String refreshToken) {
            loggedOut = true;
            deletedRefreshToken = refreshToken;
        }
    }

    private static class FakeCurrentUser extends CurrentUserService {
        private String userId;

        @Override
        public String userId() {
            return userId;
        }
    }

    private static class FakeMailer extends EmailVerificationMailer {
        private String lastTo;
        private String lastDisplayName;
        private String lastToken;

        private FakeMailer() {
            super(null, "noreply@example.com", "http://localhost/verify?token=%s");
        }

        @Override
        public void send(String to, String displayName, String token, long expiresInSeconds) {
            lastTo = to;
            lastDisplayName = displayName;
            lastToken = token;
        }
    }
}
