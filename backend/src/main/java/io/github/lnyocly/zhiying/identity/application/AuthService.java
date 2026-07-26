package io.github.lnyocly.zhiying.identity.application;

import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.billing.application.CreditService;
import io.github.lnyocly.zhiying.billing.application.SubscriptionService;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import io.github.lnyocly.zhiying.common.security.SessionTokenService;
import io.github.lnyocly.zhiying.identity.api.AuthSessionResponse;
import io.github.lnyocly.zhiying.identity.api.EmailVerificationSentResponse;
import io.github.lnyocly.zhiying.identity.api.LoginRequest;
import io.github.lnyocly.zhiying.identity.api.RegisterRequest;
import io.github.lnyocly.zhiying.identity.api.UserResponse;
import io.github.lnyocly.zhiying.identity.persistence.EmailVerificationEntity;
import io.github.lnyocly.zhiying.identity.persistence.EmailVerificationMapper;
import io.github.lnyocly.zhiying.identity.persistence.UserCredentialEntity;
import io.github.lnyocly.zhiying.identity.persistence.UserCredentialMapper;
import io.github.lnyocly.zhiying.identity.persistence.UserEntity;
import io.github.lnyocly.zhiying.identity.persistence.UserMapper;
import io.github.lnyocly.zhiying.ops.application.AuditLogService;
import io.github.lnyocly.zhiying.ops.application.FeatureFlagService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class AuthService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserMapper users;
    private final UserCredentialMapper credentials;
    private final EmailVerificationMapper verifications;
    private final PasswordEncoder passwordEncoder;
    private final SessionTokenService tokens;
    private final CurrentUserService currentUser;
    private final EmailVerificationMailer mailer;
    private final FeatureFlagService featureFlags;
    private final AuditLogService audit;
    private final CreditService creditService;
    private final SubscriptionService subscriptionService;
    private final long emailVerificationTimeoutSeconds;

    public AuthService(
            UserMapper users,
            UserCredentialMapper credentials,
            EmailVerificationMapper verifications,
            PasswordEncoder passwordEncoder,
            SessionTokenService tokens,
            CurrentUserService currentUser,
            EmailVerificationMailer mailer,
            FeatureFlagService featureFlags,
            AuditLogService audit,
            CreditService creditService,
            SubscriptionService subscriptionService,
            @Value("${zhiying.auth.email-verification-timeout-seconds:1800}") long emailVerificationTimeoutSeconds
    ) {
        this.users = users;
        this.credentials = credentials;
        this.verifications = verifications;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
        this.currentUser = currentUser;
        this.mailer = mailer;
        this.featureFlags = featureFlags;
        this.audit = audit;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
        this.emailVerificationTimeoutSeconds = emailVerificationTimeoutSeconds;
    }

    @Transactional
    public EmailVerificationSentResponse register(RegisterRequest request) {
        if (!featureFlags.enabled(FeatureFlagService.REGISTRATION)) {
            audit.record(null, "auth.register", "registration", "denied");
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
                "pending_email",
                now,
                now
        );
        try {
            users.insert(user);
            credentials.insert(new UserCredentialEntity(user.getId(), passwordEncoder.encode(request.password()), now));
            String verificationToken = randomToken();
            verifications.insert(new EmailVerificationEntity(
                    "emv_" + UUID.randomUUID(),
                    user.getId(),
                    user.getEmail(),
                    hash(verificationToken),
                    now.plusSeconds(emailVerificationTimeoutSeconds),
                    null,
                    now
            ));
            mailer.send(user.getEmail(), user.getDisplayName(), verificationToken, emailVerificationTimeoutSeconds);
            audit.record(user.getId(), "auth.register", user.getId(), "success");
        } catch (DuplicateKeyException exception) {
            throw problem(HttpStatus.CONFLICT, "auth_email_taken", "邮箱已注册");
        }
        return new EmailVerificationSentResponse("email-verification-sent.v1", user.getEmail(), emailVerificationTimeoutSeconds);
    }

    @Transactional
    public AuthSessionResponse verifyEmail(String token) {
        Instant now = Instant.now();
        EmailVerificationEntity verification = verifications.findValid(hash(token), now);
        if (verification == null) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_email_verification_invalid", "邮箱验证链接无效或已过期");
        }
        UserEntity user = users.findById(verification.getUserId());
        if (user == null) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_email_verification_invalid", "邮箱验证链接无效或已过期");
        }
        if (verifications.markUsed(verification.getId(), now) != 1) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_email_verification_invalid", "邮箱验证链接无效或已过期");
        }
        users.updateStatus(user.getId(), "active", now);
        user.setStatus("active");
        // Provision credit account and assign the free plan on first activation.
        if (creditService != null) {
            creditService.onboardNewUser(user.getId(), subscriptionService);
        }
        audit.record(user.getId(), "auth.verify_email", user.getId(), "success");
        return session(user);
    }

    public AuthSessionResponse login(LoginRequest request) {
        if (!featureFlags.enabled(FeatureFlagService.AUTH_LOGIN)) {
            audit.record(null, "auth.login", "login", "denied");
            throw problem(HttpStatus.LOCKED, "auth_login_disabled", "登录已临时关闭");
        }
        UserEntity user = users.findByEmailNormalized(normalizeEmail(request.email()));
        UserCredentialEntity credential = user == null ? null : credentials.findByUserId(user.getId());
        if (user == null || credential == null || !passwordEncoder.matches(request.password(), credential.getPasswordHash())) {
            audit.record(null, "auth.login", "login", "failure");
            throw problem(HttpStatus.UNAUTHORIZED, "auth_invalid_credentials", "邮箱或密码错误");
        }
        if ("pending_email".equals(user.getStatus())) {
            audit.record(user.getId(), "auth.login", user.getId(), "email_unverified");
            throw problem(HttpStatus.FORBIDDEN, "auth_email_unverified", "请先完成邮箱验证");
        }
        if (!"active".equals(user.getStatus())) {
            audit.record(user.getId(), "auth.login", user.getId(), "forbidden");
            throw problem(HttpStatus.FORBIDDEN, "auth_forbidden", "账号不可用");
        }
        audit.record(user.getId(), "auth.login", user.getId(), "success");
        return session(user);
    }

    public AuthSessionResponse refresh(String refreshToken) {
        SessionTokenService.TokenPair pair = tokens.refresh(refreshToken);
        UserEntity user = users.findById(pair.userId());
        if (user == null || !"active".equals(user.getStatus())) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期");
        }
        audit.record(user.getId(), "auth.refresh", user.getId(), "success");
        return session(user, pair);
    }

    public void logout(String refreshToken) {
        audit.record(currentUser.userId(), "auth.logout", "session", "success");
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

    private String randomToken() {
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("无法生成验证 token hash", exception);
        }
    }

    private ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }
}
