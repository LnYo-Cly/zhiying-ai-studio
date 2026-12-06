package io.github.lnyocly.zhiying.cases.identity.oidc;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.AuthSessionResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.OidcCallbackRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderSummaryResponseDTO;
import io.github.lnyocly.zhiying.cases.identity.AuthSessions;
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
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenInvalidException;
import io.github.lnyocly.zhiying.domain.identity.model.OidcLoginAttempt;
import io.github.lnyocly.zhiying.domain.identity.model.OidcProviderMetadata;
import io.github.lnyocly.zhiying.domain.identity.model.OidcTokenResponse;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUnavailableException;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUserInfo;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * OIDC 登录/绑定用例（设计 §3、§4.2、§4.3）。
 * <p>已关联身份直接签发知影会话；未关联走 {@link OidcAccountLinking} 的邮箱合并/JIT 建号策略，
 * 策略拒绝时回 {@code account_not_linked}。回调在两条分支上都要过域名限制。
 */
@Service
public class OidcLoginCaseImpl {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Set<String> ALLOWED_ALGS = Set.of("RS256", "PS256", "ES256");
    private static final String DEFAULT_SCOPES = "openid email profile";
    private static final Duration ATTEMPT_TTL = Duration.ofSeconds(600);

    public record AuthorizeResult(String authorizeUrl, String state) {
    }

    /** session 为 null 表示"只绑定、不改动当前会话"的 link 分支。 */
    public record CallbackResult(AuthSessionResponseDTO session, String redirectTo) {
    }

    private final OidcProviderRepository providers;
    private final ExternalAccountRepository externalAccounts;
    private final OidcLoginAttemptStore attempts;
    private final OidcProviderClient client;
    private final IdTokenVerifier idTokenVerifier;
    private final SessionTokenPort tokens;
    private final UserRepository users;
    private final OidcAccountLinking accountLinking;
    private final ProviderSecretCipher secretCipher;
    private final AuditLogCaseImpl audit;
    private final CurrentUserPort currentUser;
    private final String redirectBaseUrl;
    private final long clockSkewSeconds;

    public OidcLoginCaseImpl(
            OidcProviderRepository providers,
            ExternalAccountRepository externalAccounts,
            OidcLoginAttemptStore attempts,
            OidcProviderClient client,
            IdTokenVerifier idTokenVerifier,
            SessionTokenPort tokens,
            UserRepository users,
            OidcAccountLinking accountLinking,
            ProviderSecretCipher secretCipher,
            AuditLogCaseImpl audit,
            CurrentUserPort currentUser,
            @Value("${zhiying.auth.oidc.redirect-base-url:http://localhost:3000/api/backend}") String redirectBaseUrl,
            @Value("${zhiying.auth.oidc.clock-skew-seconds:120}") long clockSkewSeconds
    ) {
        this.providers = providers;
        this.externalAccounts = externalAccounts;
        this.attempts = attempts;
        this.client = client;
        this.idTokenVerifier = idTokenVerifier;
        this.tokens = tokens;
        this.users = users;
        this.accountLinking = accountLinking;
        this.secretCipher = secretCipher;
        this.audit = audit;
        this.currentUser = currentUser;
        this.redirectBaseUrl = redirectBaseUrl;
        this.clockSkewSeconds = clockSkewSeconds;
    }

    /** 登录页只看到 code + displayName，不暴露 issuer/client_id（§3.1）。 */
    public List<OidcProviderSummaryResponseDTO> listProviders() {
        return providers.findEnabled().stream()
                .map(provider -> new OidcProviderSummaryResponseDTO(provider.getCode(), provider.getDisplayName()))
                .toList();
    }

    public AuthorizeResult authorize(String providerCode, String returnTo) {
        return start(enabledProvider(providerCode), OidcReturnTo.sanitize(returnTo), null);
    }

    public AuthorizeResult link(String providerCode) {
        return start(enabledProvider(providerCode), null, currentUser.userId());
    }

    private AuthorizeResult start(OidcProviderEntity provider, String returnTo, String linkUserId) {
        OidcProviderMetadata metadata;
        try {
            metadata = client.metadata(provider.getIssuer());
        } catch (OidcUnavailableException unavailable) {
            throw unavailable();
        }
        String state = randomToken();
        String nonce = randomToken();
        String verifier = randomToken();
        String redirectUri = redirectUri(provider);
        OidcLoginAttempt attempt = new OidcLoginAttempt(
                provider.getCode(), provider.getIssuer(), nonce, verifier, redirectUri, returnTo, linkUserId, Instant.now());
        try {
            attempts.save(state, attempt, ATTEMPT_TTL);
        } catch (OidcUnavailableException unavailable) {
            throw unavailable();
        }
        String url = metadata.authorizationEndpoint()
                + (metadata.authorizationEndpoint().contains("?") ? "&" : "?")
                + "response_type=code"
                + "&client_id=" + encode(provider.getClientId())
                + "&scope=" + encode(scopes(provider))
                + "&redirect_uri=" + encode(redirectUri)
                + "&state=" + encode(state)
                + "&nonce=" + encode(nonce)
                + "&code_challenge=" + encode(codeChallenge(verifier))
                + "&code_challenge_method=S256";
        return new AuthorizeResult(url, state);
    }

    /**
     * 回调：先消费事务记录再比对 state（失败也不给重试同一个 state 的机会），
     * 之后换 token、验 ID Token、按尝试记录里的 linkUserId 分流。
     */
    public CallbackResult callback(String providerCode, OidcCallbackRequestDTO params, String stateCookie) {
        String state = params == null ? null : params.state();
        OidcLoginAttempt attempt = null;
        if (state != null && !state.isBlank()) {
            try {
                attempt = attempts.takeOnce(state);
            } catch (OidcUnavailableException unavailable) {
                throw unavailable();
            }
        }
        if (!constantTimeEquals(state, stateCookie) || attempt == null) {
            throw problem(HttpStatus.BAD_REQUEST, "oidc_state_invalid", "登录请求已失效，请重新发起");
        }
        if (!attempt.providerCode().equals(providerCode)) {
            throw problem(HttpStatus.BAD_REQUEST, "oidc_state_invalid", "登录请求已失效，请重新发起");
        }
        OidcProviderEntity provider = enabledProvider(providerCode);
        if (params.error() != null && !params.error().isBlank()) {
            // IdP 的错误码只用来定位审计，不进 URL、不回显（§6.1 第 2 条）
            audit.record(null, "auth.oidc.login", providerCode, "idp_error");
            return new CallbackResult(null, OidcErrors.loginRedirect(OidcErrors.IDP_ERROR));
        }
        if (params.code() == null || params.code().isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "oidc_code_missing", "回调缺少授权码");
        }
        OidcIdTokenClaims claims = verifyIdToken(provider, attempt, params.code());
        // 域名限制：登录与 link 两条分支、含已关联身份都要过（§4.3 末段、§8 负向 10）
        if (!EmailDomainRules.allows(provider.getAllowedEmailDomains(), claims.email())) {
            audit.record(attempt.linkUserId(), "auth.oidc.login", provider.getCode(), "email_domain_not_allowed");
            return new CallbackResult(null, OidcErrors.loginRedirect(OidcErrors.EMAIL_DOMAIN_NOT_ALLOWED));
        }
        return attempt.linkUserId() == null
                ? login(provider, attempt, claims)
                : linkIdentity(provider, attempt, claims);
    }

    private OidcIdTokenClaims verifyIdToken(OidcProviderEntity provider, OidcLoginAttempt attempt, String code) {
        try {
            OidcTokenResponse tokenResponse = client.exchangeCode(
                    provider.getIssuer(), provider.getClientId(), clientSecret(provider),
                    code, attempt.redirectUri(), attempt.codeVerifier());
            OidcIdTokenClaims claims = idTokenVerifier.verify(tokenResponse.idToken(), new OidcIdTokenExpectations(
                    provider.getIssuer(), provider.getClientId(), attempt.nonce(),
                    allowedAlgs(provider), clockSkewSeconds));
            return provider.isFetchUserinfo() ? mergeUserInfo(claims, client.userInfo(provider.getIssuer(), tokenResponse.accessToken())) : claims;
        } catch (OidcIdTokenInvalidException invalid) {
            audit.record(null, "auth.oidc.login", provider.getCode(), "id_token_invalid");
            throw problem(HttpStatus.UNAUTHORIZED, "oidc_id_token_invalid", "身份令牌校验失败");
        } catch (OidcUnavailableException unavailable) {
            throw unavailable();
        }
    }

    /** userinfo 的 sub 必须与 ID Token 的 sub 相等（裁决 #6 / OIDC Core）。 */
    private OidcIdTokenClaims mergeUserInfo(OidcIdTokenClaims claims, OidcUserInfo userInfo) {
        if (userInfo == null || !claims.subject().equals(userInfo.subject())) {
            throw problem(HttpStatus.UNAUTHORIZED, "oidc_id_token_invalid", "身份令牌校验失败");
        }
        return new OidcIdTokenClaims(
                claims.subject(),
                claims.email() != null ? claims.email() : userInfo.email(),
                claims.emailVerified() != null ? claims.emailVerified() : userInfo.emailVerified(),
                claims.name() != null ? claims.name() : userInfo.name());
    }

    private CallbackResult login(OidcProviderEntity provider, OidcLoginAttempt attempt, OidcIdTokenClaims claims) {
        ExternalAccountEntity identity = externalAccounts.findByIssuerAndSubject(provider.getIssuer(), claims.subject());
        if (identity == null) {
            UserEntity linked;
            try {
                linked = accountLinking.resolve(provider, claims);
            } catch (DuplicateKeyException raced) {
                // 并发撞 email_normalized / (issuer, subject) 唯一约束：不加重试，按未关联处理（§4.3）
                linked = null;
            }
            if (linked == null) {
                audit.record(null, "auth.oidc.login", provider.getCode(), "account_not_linked");
                return new CallbackResult(null, OidcErrors.loginRedirect(OidcErrors.ACCOUNT_NOT_LINKED));
            }
            return new CallbackResult(AuthSessions.of(tokens.create(linked.getId()), linked),
                    OidcReturnTo.sanitize(attempt.returnTo()));
        }
        UserEntity user = users.findById(identity.getUserId());
        if (user == null || !"active".equals(user.getStatus())) {
            audit.record(user == null ? null : user.getId(), "auth.oidc.login", provider.getCode(), "forbidden");
            if (user != null && "pending_email".equals(user.getStatus())) {
                throw problem(HttpStatus.FORBIDDEN, "auth_email_unverified", "请先完成邮箱验证");
            }
            throw problem(HttpStatus.FORBIDDEN, "auth_forbidden", "账号不可用");
        }
        externalAccounts.updateObservation(identity.getId(), claims.email(),
                Boolean.TRUE.equals(claims.emailVerified()), Instant.now());
        audit.record(user.getId(), "auth.oidc.login", provider.getCode(), "success",
                observation(provider, claims));
        return new CallbackResult(AuthSessions.of(tokens.create(user.getId()), user), OidcReturnTo.sanitize(attempt.returnTo()));
    }

    private CallbackResult linkIdentity(OidcProviderEntity provider, OidcLoginAttempt attempt, OidcIdTokenClaims claims) {
        UserEntity target = users.findById(attempt.linkUserId());
        if (target == null || !"active".equals(target.getStatus())) {
            audit.record(attempt.linkUserId(), "auth.oidc.link", provider.getCode(), "forbidden");
            throw problem(HttpStatus.FORBIDDEN, "auth_forbidden", "账号不可用");
        }
        ExternalAccountEntity existing = externalAccounts.findByIssuerAndSubject(provider.getIssuer(), claims.subject());
        if (existing != null && !existing.getUserId().equals(attempt.linkUserId())) {
            audit.record(attempt.linkUserId(), "auth.oidc.link", provider.getCode(), "identity_taken",
                    observation(provider, claims));
            return new CallbackResult(null, OidcErrors.loginRedirect(OidcErrors.IDENTITY_TAKEN));
        }
        if (existing == null) {
            try {
                externalAccounts.insert(new ExternalAccountEntity(
                        "ext_" + UUID.randomUUID(), provider.getId(), provider.getIssuer(), claims.subject(),
                        attempt.linkUserId(), claims.email(), Boolean.TRUE.equals(claims.emailVerified()),
                        Instant.now(), null));
            } catch (DuplicateKeyException taken) {
                // unique (issuer, subject) 直接给出 DB 层结论，不额外查一遍（§4.3）
                audit.record(attempt.linkUserId(), "auth.oidc.link", provider.getCode(), "identity_taken",
                        observation(provider, claims));
                return new CallbackResult(null, OidcErrors.loginRedirect(OidcErrors.IDENTITY_TAKEN));
            }
        }
        audit.record(attempt.linkUserId(), "auth.oidc.link", provider.getCode(), "success", observation(provider, claims));
        return new CallbackResult(null, "/settings?linked=" + encode(provider.getCode()));
    }

    private Map<String, String> observation(OidcProviderEntity provider, OidcIdTokenClaims claims) {
        return Map.of(
                "issuer", provider.getIssuer(),
                "subject", claims.subject(),
                "email", claims.email() == null ? "" : claims.email(),
                "emailVerified", String.valueOf(Boolean.TRUE.equals(claims.emailVerified())));
    }

    private OidcProviderEntity enabledProvider(String code) {
        OidcProviderEntity provider = code == null ? null : providers.findEnabledByCode(code);
        if (provider == null) {
            throw problem(HttpStatus.NOT_FOUND, "oidc_provider_not_found", "身份提供方不存在或已停用");
        }
        return provider;
    }

    private String clientSecret(OidcProviderEntity provider) {
        String cipher = provider.getClientSecretCipher();
        return cipher == null || cipher.isBlank() ? null : secretCipher.decrypt(cipher);
    }

    private String redirectUri(OidcProviderEntity provider) {
        String base = redirectBaseUrl == null || redirectBaseUrl.isBlank()
                ? "http://localhost:3000/api/backend" : redirectBaseUrl.trim();
        if (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        return base + "/api/v1/auth/oidc/" + provider.getCode() + "/callback";
    }

    private String scopes(OidcProviderEntity provider) {
        return provider.getScopes() == null || provider.getScopes().isBlank() ? DEFAULT_SCOPES : provider.getScopes().trim();
    }

    /** 只接受 RS256/PS256/ES256，并可按提供方收窄；未知算法收窄为零则回落默认 RS256。 */
    private List<String> allowedAlgs(OidcProviderEntity provider) {
        List<String> algs = new ArrayList<>();
        if (provider.getSigningAlgs() != null) {
            for (String raw : provider.getSigningAlgs().split(",")) {
                String alg = raw.trim().toUpperCase(Locale.ROOT);
                if (ALLOWED_ALGS.contains(alg) && !algs.contains(alg)) {
                    algs.add(alg);
                }
            }
        }
        return algs.isEmpty() ? List.of("RS256") : List.copyOf(algs);
    }

    private static boolean constantTimeEquals(String left, String right) {
        if (left == null || right == null) {
            return false;
        }
        return MessageDigest.isEqual(left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
    }

    private static String randomToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String codeChallenge(String verifier) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (Exception exception) {
            throw new IllegalStateException("SHA-256 unavailable", exception);
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }

    private static ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }

    private static ApiProblem unavailable() {
        return problem(HttpStatus.SERVICE_UNAVAILABLE, "oidc_unavailable", "身份提供方暂时不可用，请稍后重试");
    }
}
