package io.github.lnyocly.zhiying.identity.application;

import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import io.github.lnyocly.zhiying.common.security.SessionTokenService;
import io.github.lnyocly.zhiying.identity.api.AuthSessionResponse;
import io.github.lnyocly.zhiying.identity.api.LoginRequest;
import io.github.lnyocly.zhiying.identity.api.RegisterRequest;
import io.github.lnyocly.zhiying.identity.api.UserResponse;
import io.github.lnyocly.zhiying.identity.persistence.UserCredentialEntity;
import io.github.lnyocly.zhiying.identity.persistence.UserCredentialMapper;
import io.github.lnyocly.zhiying.identity.persistence.UserEntity;
import io.github.lnyocly.zhiying.identity.persistence.UserMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class AuthService {

    private final UserMapper users;
    private final UserCredentialMapper credentials;
    private final PasswordEncoder passwordEncoder;
    private final SessionTokenService tokens;
    private final CurrentUserService currentUser;
    private final boolean registrationEnabled;

    public AuthService(
            UserMapper users,
            UserCredentialMapper credentials,
            PasswordEncoder passwordEncoder,
            SessionTokenService tokens,
            CurrentUserService currentUser,
            @Value("${zhiying.registration.enabled:true}") boolean registrationEnabled
    ) {
        this.users = users;
        this.credentials = credentials;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
        this.currentUser = currentUser;
        this.registrationEnabled = registrationEnabled;
    }

    @Transactional
    public AuthSessionResponse register(RegisterRequest request) {
        if (!registrationEnabled) {
            throw problem(HttpStatus.LOCKED, "registration_disabled", "注册已关闭");
        }

        String email = request.email().trim();
        String normalized = normalizeEmail(email);
        if (users.findByEmailNormalized(normalized) != null) {
            throw problem(HttpStatus.CONFLICT, "auth_email_taken", "邮箱已注册");
        }

        Instant now = Instant.now();
        UserEntity user = new UserEntity(
                "usr_" + UUID.randomUUID(),
                email,
                normalized,
                displayName(request.displayName(), email),
                "active",
                now,
                now
        );
        try {
            users.insert(user);
            credentials.insert(new UserCredentialEntity(user.getId(), passwordEncoder.encode(request.password()), now));
        } catch (DuplicateKeyException exception) {
            throw problem(HttpStatus.CONFLICT, "auth_email_taken", "邮箱已注册");
        }
        return session(user);
    }

    public AuthSessionResponse login(LoginRequest request) {
        UserEntity user = users.findByEmailNormalized(normalizeEmail(request.email()));
        UserCredentialEntity credential = user == null ? null : credentials.findByUserId(user.getId());
        if (user == null || credential == null || !passwordEncoder.matches(request.password(), credential.getPasswordHash())) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_invalid_credentials", "邮箱或密码错误");
        }
        if (!"active".equals(user.getStatus())) {
            throw problem(HttpStatus.FORBIDDEN, "auth_forbidden", "账号不可用");
        }
        return session(user);
    }

    public AuthSessionResponse refresh(String refreshToken) {
        SessionTokenService.TokenPair pair = tokens.refresh(refreshToken);
        UserEntity user = users.findById(pair.userId());
        if (user == null || !"active".equals(user.getStatus())) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期");
        }
        return session(user, pair);
    }

    public void logout(String refreshToken) {
        tokens.logout(refreshToken);
    }

    public UserResponse me() {
        UserEntity user = users.findById(currentUser.userId());
        if (user == null || !"active".equals(user.getStatus())) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期");
        }
        return toUser(user);
    }

    private AuthSessionResponse session(UserEntity user) {
        return session(user, tokens.create(user.getId()));
    }

    private AuthSessionResponse session(UserEntity user, SessionTokenService.TokenPair pair) {
        return new AuthSessionResponse(
                "auth-session.v1",
                pair.accessToken(),
                pair.refreshToken(),
                "Bearer",
                pair.accessExpiresInSeconds(),
                pair.refreshExpiresInSeconds(),
                toUser(user)
        );
    }

    private UserResponse toUser(UserEntity user) {
        return new UserResponse(user.getId(), user.getEmail(), user.getDisplayName(), List.of("USER"));
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private String displayName(String displayName, String email) {
        if (displayName != null && !displayName.isBlank()) {
            return displayName.trim();
        }
        return email.substring(0, email.indexOf('@'));
    }

    private ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }
}
