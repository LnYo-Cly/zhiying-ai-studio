package io.github.lnyocly.zhiying.identity.application;

import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import io.github.lnyocly.zhiying.common.security.SessionTokenService;
import io.github.lnyocly.zhiying.identity.api.AuthSessionResponse;
import io.github.lnyocly.zhiying.identity.api.LoginRequest;
import io.github.lnyocly.zhiying.identity.api.RegisterRequest;
import io.github.lnyocly.zhiying.identity.persistence.UserCredentialEntity;
import io.github.lnyocly.zhiying.identity.persistence.UserCredentialMapper;
import io.github.lnyocly.zhiying.identity.persistence.UserEntity;
import io.github.lnyocly.zhiying.identity.persistence.UserMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;

class AuthServiceTest {

    private final InMemoryUsers users = new InMemoryUsers();
    private final InMemoryCredentials credentials = new InMemoryCredentials();
    private final FakeTokens tokens = new FakeTokens();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private AuthService service;

    @BeforeEach
    void setUp() {
        service = new AuthService(
                users,
                credentials,
                new BCryptPasswordEncoder(),
                tokens,
                currentUser,
                true
        );
    }

    @Test
    void registersUserAndHashesPassword() {
        AuthSessionResponse response = service.register(register("Creator@Example.com", "知影创作者"));

        assertEquals("auth-session.v1", response.schemaVersion());
        assertEquals("Bearer", response.tokenType());
        assertEquals("知影创作者", response.user().displayName());
        assertEquals("creator@example.com", users.findById(response.user().userId()).getEmailNormalized());
        assertNotEquals("minimum-10-chars", credentials.findByUserId(response.user().userId()).getPasswordHash());
        assertTrue(credentials.findByUserId(response.user().userId()).getPasswordHash().startsWith("$2"));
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
    void rejectsWrongPassword() {
        service.register(register("creator@example.com", "A"));

        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> service.login(new LoginRequest("creator@example.com", "wrong-password")));

        assertEquals(HttpStatus.UNAUTHORIZED, problem.status());
        assertEquals("auth_invalid_credentials", problem.code());
    }

    @Test
    void refreshIssuesNewAccessToken() {
        AuthSessionResponse registered = service.register(register("creator@example.com", "A"));

        AuthSessionResponse refreshed = service.refresh(registered.refreshToken());

        assertEquals(registered.user().userId(), refreshed.user().userId());
        assertNotEquals(registered.accessToken(), refreshed.accessToken());
    }

    @Test
    void logoutRevokesAccessAndSubmittedRefresh() {
        AuthSessionResponse registered = service.register(register("creator@example.com", "A"));

        service.logout(registered.refreshToken());

        assertTrue(tokens.loggedOut);
        assertEquals(registered.refreshToken(), tokens.deletedRefreshToken);
    }

    @Test
    void meReturnsCurrentUser() {
        AuthSessionResponse registered = service.register(register("creator@example.com", "A"));
        currentUser.userId = registered.user().userId();

        assertEquals(registered.user().userId(), service.me().userId());
    }

    private RegisterRequest register(String email, String displayName) {
        return new RegisterRequest(email, "minimum-10-chars", displayName);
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
}
