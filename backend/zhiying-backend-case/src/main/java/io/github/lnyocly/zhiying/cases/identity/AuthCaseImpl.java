package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.api.identity.dto.AuthSessionResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.EmailVerificationSentResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.LoginRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.RegisterRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.UserResponseDTO;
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
import io.github.lnyocly.zhiying.cases.identity.oidc.SsoEnforcement;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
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
public class AuthCaseImpl implements IAuthCase {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository users;
    private final UserCredentialRepository credentials;
    private final EmailVerificationRepository verifications;
    private final PasswordHasher passwordHasher;
    private final SessionTokenPort tokens;
    private final CurrentUserPort currentUser;
    private final EmailVerificationMailPort mailer;
    private final FeatureFlagCaseImpl featureFlags;
    private final AuditLogCaseImpl audit;
    private final SsoEnforcement ssoEnforcement;
    private final CreditCaseImpl creditService;
    private final SubscriptionCaseImpl subscriptionService;
    private final long emailVerificationTimeoutSeconds;
    private final io.github.lnyocly.zhiying.domain.identity.adapter.repository.PasswordResetTokenRepository resets;
    private final io.github.lnyocly.zhiying.domain.identity.adapter.port.PasswordResetMailPort resetMailer;
    private final long passwordResetTimeoutSeconds;

    public AuthCaseImpl(
            UserRepository users,
            UserCredentialRepository credentials,
            EmailVerificationRepository verifications,
            PasswordHasher passwordHasher,
            SessionTokenPort tokens,
            CurrentUserPort currentUser,
            EmailVerificationMailPort mailer,
            FeatureFlagCaseImpl featureFlags,
            AuditLogCaseImpl audit,
            SsoEnforcement ssoEnforcement,
            CreditCaseImpl creditService,
            SubscriptionCaseImpl subscriptionService,
            @Value("${zhiying.auth.email-verification-timeout-seconds:1800}") long emailVerificationTimeoutSeconds,
            io.github.lnyocly.zhiying.domain.identity.adapter.repository.PasswordResetTokenRepository resets,
            io.github.lnyocly.zhiying.domain.identity.adapter.port.PasswordResetMailPort resetMailer,
            @Value("${zhiying.auth.password-reset-timeout-seconds:1800}") long passwordResetTimeoutSeconds
    ) {
        this.users = users;
        this.credentials = credentials;
        this.verifications = verifications;
        this.passwordHasher = passwordHasher;
        this.tokens = tokens;
        this.currentUser = currentUser;
        this.mailer = mailer;
        this.featureFlags = featureFlags;
        this.audit = audit;
        this.ssoEnforcement = ssoEnforcement;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
        this.emailVerificationTimeoutSeconds = emailVerificationTimeoutSeconds;
        this.resets = resets;
        this.resetMailer = resetMailer;
        this.passwordResetTimeoutSeconds = passwordResetTimeoutSeconds;
    }

    /** 密码找回：无论邮箱是否注册都返回同一形状（防账号枚举）；命中且未禁用才发信，不跨 SMTP 持有 DB 事务。 */
    public io.github.lnyocly.zhiying.api.identity.dto.ForgotPasswordSentResponseDTO forgotPassword(String email) {
        if (ssoEnforcement.requiredFor(email)) {
            // 强制 SSO 的域：静默不发信，响应形状与未命中完全一致（§5.3、裁决 #13）
            return new io.github.lnyocly.zhiying.api.identity.dto.ForgotPasswordSentResponseDTO(email, passwordResetTimeoutSeconds);
        }
        String normalized = normalizeEmail(email);
        io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity user = users.findByEmailNormalized(normalized);
        if (user != null && !"disabled".equals(user.getStatus())) {
            Instant now = Instant.now();
            String token = randomToken();
            resets.insert(new io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity(
                    "rst_" + UUID.randomUUID(), user.getId(), hash(token),
                    now.plusSeconds(passwordResetTimeoutSeconds), null, now));
            try {
                resetMailer.send(user.getEmail(), user.getDisplayName(), token, passwordResetTimeoutSeconds);
                audit.record(user.getId(), "auth.forgot_password", user.getId(), "success");
            } catch (RuntimeException mailFailure) {
                // 发信失败不向外区分（防枚举）；token 已落库，用户可重试
                audit.record(user.getId(), "auth.forgot_password", user.getId(), "mail_failed");
            }
        }
        return new io.github.lnyocly.zhiying.api.identity.dto.ForgotPasswordSentResponseDTO(email, passwordResetTimeoutSeconds);
    }

    /** 重置密码：token 一次性 CAS 消费、30 分钟有效；成功后更新凭证、吊销全部重置 token 并踢出旧会话。 */
    @Transactional
    public io.github.lnyocly.zhiying.api.identity.dto.ResetPasswordResponseDTO resetPassword(String token, String newPassword) {
        Instant now = Instant.now();
        io.github.lnyocly.zhiying.domain.identity.model.entity.PasswordResetTokenEntity reset = resets.findValid(hash(token), now);
        if (reset == null) {
            audit.record(null, "auth.reset_password", "password-reset", "denied");
            throw problem(HttpStatus.UNAUTHORIZED, "auth_password_reset_invalid", "重置链接无效或已过期");
        }
        UserEntity user = users.findById(reset.getUserId());
        if (user == null) {
            throw problem(HttpStatus.NOT_FOUND, "auth_password_reset_user_missing", "账号不存在");
        }
        if ("disabled".equals(user.getStatus())) {
            audit.record(user.getId(), "auth.reset_password", user.getId(), "forbidden");
            throw problem(HttpStatus.FORBIDDEN, "auth_forbidden", "账号不可用");
        }
        if (ssoEnforcement.requiredFor(user.getEmail())) {
            // 强制 SSO 的域禁止「凭邮件重置设密码」，否则等于绕过只用 SSO（裁决 #13）
            audit.record(user.getId(), "auth.reset_password", user.getId(), "sso_required");
            throw problem(HttpStatus.FORBIDDEN, "auth_sso_required", "该邮箱域必须使用企业 SSO 登录");
        }
        if (resets.markUsed(reset.getId(), now) != 1) {
            audit.record(user.getId(), "auth.reset_password", user.getId(), "denied");
            throw problem(HttpStatus.UNAUTHORIZED, "auth_password_reset_invalid", "重置链接无效或已过期");
        }
        // 无凭证行 = OIDC 建号用户没有密码（§4.4）：凭邮箱所有权设置第一个密码，不是 404
        String passwordHash = passwordHasher.encode(newPassword);
        if (credentials.updatePasswordHash(user.getId(), passwordHash, now) == 0) {
            credentials.insert(new UserCredentialEntity(user.getId(), passwordHash, now));
        }
        resets.revokeAllByUser(user.getId(), now);
        tokens.kickout(user.getId());
        audit.record(reset.getUserId(), "auth.reset_password", reset.getUserId(), "success");
        return new io.github.lnyocly.zhiying.api.identity.dto.ResetPasswordResponseDTO(true);
    }

    @Transactional
    public EmailVerificationSentResponseDTO register(RegisterRequestDTO request) {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.REGISTRATION)) {
            audit.record(null, "auth.register", "registration", "denied");
            throw problem(HttpStatus.LOCKED, "registration_disabled", "注册已关闭");
        }
        if (ssoEnforcement.requiredFor(request.email())) {
            audit.record(null, "auth.register", "registration", "sso_required");
            throw problem(HttpStatus.FORBIDDEN, "auth_sso_required", "该邮箱域必须使用企业 SSO 登录");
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
            credentials.insert(new UserCredentialEntity(user.getId(), passwordHasher.encode(request.password()), now));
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
        return new EmailVerificationSentResponseDTO("email-verification-sent.v1", user.getEmail(), emailVerificationTimeoutSeconds);
    }

    @Transactional
    public AuthSessionResponseDTO verifyEmail(String token) {
        Instant now = Instant.now();
        EmailVerificationEntity verification = verifications.findValid(hash(token), now);
        if (verification == null) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_email_verification_invalid", "邮箱验证链接无效或已过期");
        }
        UserEntity user = users.findById(verification.getUserId());
        if (user == null) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_email_verification_invalid", "邮箱验证链接无效或已过期");
        }
        if ("disabled".equals(user.getStatus())) {
            audit.record(user.getId(), "auth.verify_email", user.getId(), "forbidden");
            throw problem(HttpStatus.FORBIDDEN, "auth_forbidden", "账号不可用");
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

    public AuthSessionResponseDTO login(LoginRequestDTO request) {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.AUTH_LOGIN)) {
            audit.record(null, "auth.login", "login", "denied");
            throw problem(HttpStatus.LOCKED, "auth_login_disabled", "登录已临时关闭");
        }
        // 只依据请求里的邮箱，放在查用户和比对密码之前（§5.3）
        if (ssoEnforcement.requiredFor(request.email())) {
            audit.record(null, "auth.login", "login", "sso_required");
            throw problem(HttpStatus.FORBIDDEN, "auth_sso_required", "该邮箱域必须使用企业 SSO 登录");
        }
        UserEntity user = users.findByEmailNormalized(normalizeEmail(request.email()));
        UserCredentialEntity credential = user == null ? null : credentials.findByUserId(user.getId());
        if (user == null || credential == null || !passwordHasher.matches(request.password(), credential.getPasswordHash())) {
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

    public AuthSessionResponseDTO refresh(String refreshToken) {
        SessionTokenPort.TokenPair pair = tokens.refresh(refreshToken);
        UserEntity user = users.findById(pair.userId());
        if (user == null || !"active".equals(user.getStatus())) {
            // refresh 已经签发新 access/refresh 对，发现账号已禁用或不存在时立即撤销，防止泄漏活跃会话
            tokens.logout(pair.refreshToken());
            tokens.kickout(pair.userId());
            throw problem(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期");
        }
        audit.record(user.getId(), "auth.refresh", user.getId(), "success");
        return session(user, pair);
    }

    public void logout(String refreshToken) {
        // 幂等 logout（契约 auth-session-cookie-v1）：cookie-only 调用没有 Bearer 上下文，
        // currentUser.userId() 会抛 auth_token_invalid——审计可缺，撤销尽力而为。
        String userId = null;
        try {
            userId = currentUser.userId();
        } catch (RuntimeException ignore) {
            // 无登录上下文（会话已失效的清理请求）
        }
        if (userId != null) {
            audit.record(userId, "auth.logout", "session", "success");
        }
        // 无论 rt 有无都必须撤 access 会话：StpUtil.logout 在无 Bearer 上下文时静默返回，
        // 保持幂等 204；rt 存在时由 adapter 删除 rt 行
        tokens.logout(refreshToken);
    }

    public UserResponseDTO me() {
        UserEntity user = users.findById(currentUser.userId());
        if (user == null || !"active".equals(user.getStatus())) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期");
        }
        return toUser(user);
    }

    private AuthSessionResponseDTO session(UserEntity user) {
        return session(user, tokens.create(user.getId()));
    }

    private AuthSessionResponseDTO session(UserEntity user, SessionTokenPort.TokenPair pair) {
        return AuthSessions.of(pair, user);
    }

    private UserResponseDTO toUser(UserEntity user) {
        String role = user.getRole();
        return new UserResponseDTO(user.getId(), user.getEmail(), user.getDisplayName(),
                role == null || role.isBlank() ? List.of("user") : List.of(role));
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
