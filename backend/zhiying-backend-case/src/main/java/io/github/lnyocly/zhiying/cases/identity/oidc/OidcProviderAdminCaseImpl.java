package io.github.lnyocly.zhiying.cases.identity.oidc;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.OidcProviderClient;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.ExternalAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 管理端 OIDC 提供方配置（设计 §5.1、§5.3）。
 * <p>`client_secret` 复用 {@code ProviderSecretCipher}（单 master key，裁决 #8），**永不回显**；
 * 更新时留空表示不改密钥。有外部身份关联的提供方不允许删除，只能停用（DB `on delete restrict`）。
 * <p>保存前做锁死检查：新配置若会让某个 {@code admin}/{@code staff} 的全部登录方式都落在强制 SSO 域里，
 * 直接拒绝而不是落库——这是提供方保存路径上唯一允许读全量用户的地方。
 */
@Service
public class OidcProviderAdminCaseImpl {

    private static final Set<String> ALLOWED_ALGS = Set.of("RS256", "PS256", "ES256");
    private static final Set<String> ALLOWED_ROLES = Set.of("user", "staff");
    private static final Set<String> ALLOWED_LINK_MODES = Set.of("manual", "auto");
    private static final Set<String> PRIVILEGED_ROLES = Set.of("admin", "staff");
    private static final String DEFAULT_SCOPES = "openid email profile";

    private final OidcProviderRepository providers;
    private final ExternalAccountRepository externalAccounts;
    private final UserRepository users;
    private final ProviderSecretCipher secretCipher;
    private final OidcProviderClient client;
    private final AuditLogCaseImpl audit;
    private final CurrentUserPort currentUser;
    private final boolean allowInsecureIssuer;

    public OidcProviderAdminCaseImpl(
            OidcProviderRepository providers,
            ExternalAccountRepository externalAccounts,
            UserRepository users,
            ProviderSecretCipher secretCipher,
            OidcProviderClient client,
            AuditLogCaseImpl audit,
            CurrentUserPort currentUser,
            @Value("${zhiying.auth.oidc.allow-insecure-issuer:false}") boolean allowInsecureIssuer
    ) {
        this.providers = providers;
        this.externalAccounts = externalAccounts;
        this.users = users;
        this.secretCipher = secretCipher;
        this.client = client;
        this.audit = audit;
        this.currentUser = currentUser;
        this.allowInsecureIssuer = allowInsecureIssuer;
    }

    public List<OidcProviderResponseDTO> list() {
        return providers.findAll().stream().map(OidcProviderAdminCaseImpl::toResponse).toList();
    }

    public OidcProviderResponseDTO create(OidcProviderRequestDTO request) {
        OidcProviderEntity provider = apply(request);
        // identity_oidc_provider.id 列宽为 varchar(40)，oidp_ (5) + 无连字符 UUID (32) = 37 字符；带连字符为 41 字符会溢出
        provider.setId("oidp_" + UUID.randomUUID().toString().replace("-", ""));
        provider.setCreatedAt(Instant.now());
        assertNoLockout(provider);
        try {
            providers.insert(provider);
        } catch (DuplicateKeyException taken) {
            throw problem(HttpStatus.CONFLICT, "oidc_provider_code_taken", "提供方 code 已存在");
        }
        client.invalidate(provider.getIssuer());
        audit.record(actor(), "admin.oidc_provider.create", provider.getCode(), "success");
        return toResponse(provider);
    }

    public OidcProviderResponseDTO update(String id, OidcProviderRequestDTO request) {
        OidcProviderEntity existing = providers.findById(id);
        if (existing == null) {
            throw problem(HttpStatus.NOT_FOUND, "oidc_provider_not_found", "身份提供方不存在");
        }
        String previousIssuer = existing.getIssuer();
        OidcProviderEntity provider = apply(request);
        provider.setId(id);
        provider.setCreatedAt(existing.getCreatedAt());
        if (provider.getClientSecretCipher() == null) {
            provider.setClientSecretCipher(existing.getClientSecretCipher());
        }
        assertNoLockout(provider);
        try {
            providers.update(provider);
        } catch (DuplicateKeyException taken) {
            throw problem(HttpStatus.CONFLICT, "oidc_provider_code_taken", "提供方 code 已存在");
        }
        // issuer 变更视为新提供方（裁决 #15）：旧 issuer 的缓存也必须失效
        client.invalidate(previousIssuer);
        client.invalidate(provider.getIssuer());
        audit.record(actor(), "admin.oidc_provider.update", provider.getCode(), "success");
        return toResponse(provider);
    }

    public void delete(String id) {
        OidcProviderEntity existing = providers.findById(id);
        if (existing == null) {
            throw problem(HttpStatus.NOT_FOUND, "oidc_provider_not_found", "身份提供方不存在");
        }
        if (externalAccounts.countByProviderId(id) > 0) {
            // 删除配置却留下外部身份指向不存在的东西是最坏的组合（§4.1）
            throw problem(HttpStatus.CONFLICT, "oidc_provider_in_use", "该提供方仍有外部身份关联，只能停用");
        }
        try {
            providers.deleteById(id);
        } catch (DataIntegrityViolationException inUse) {
            throw problem(HttpStatus.CONFLICT, "oidc_provider_in_use", "该提供方仍有外部身份关联，只能停用");
        }
        client.invalidate(existing.getIssuer());
        audit.record(actor(), "admin.oidc_provider.delete", existing.getCode(), "success");
    }

    /**
     * 按「保存之后的状态」算全部启用提供方的强制域并集，再检查每个 active 的 admin/staff：
     * 域被覆盖的账号必须至少有一条外部身份，且该身份所属提供方在保存后仍启用、issuer 未变（§5.3）。
     */
    private void assertNoLockout(OidcProviderEntity candidate) {
        Map<String, OidcProviderEntity> afterSave = new LinkedHashMap<>();
        for (OidcProviderEntity row : providers.findAll()) {
            afterSave.put(row.getId(), row);
        }
        afterSave.put(candidate.getId(), candidate);
        Set<String> enforced = new HashSet<>();
        for (OidcProviderEntity row : afterSave.values()) {
            if (row.isEnabled()) {
                enforced.addAll(EmailDomainRules.parse(row.getEnforceForDomains()));
            }
        }
        if (enforced.isEmpty()) {
            return;
        }
        for (UserEntity user : users.findAll()) {
            if (!"active".equals(user.getStatus()) || !PRIVILEGED_ROLES.contains(user.getRole())) {
                continue;
            }
            String host = EmailDomainRules.host(user.getEmail());
            if (host == null || !enforced.contains(host)) {
                continue;
            }
            boolean usable = false;
            for (ExternalAccountEntity identity : externalAccounts.findByUserId(user.getId())) {
                OidcProviderEntity owner = afterSave.get(identity.getProviderId());
                // issuer 变更视为新提供方（裁决 #15）：旧 issuer 下的身份登录时匹配不上，不算可用
                if (owner != null && owner.isEnabled() && owner.getIssuer().equals(identity.getIssuer())) {
                    usable = true;
                    break;
                }
            }
            if (!usable) {
                throw problem(HttpStatus.CONFLICT, "identity_sso_lockout",
                        "保存后账号 " + user.getEmail() + " 将没有任何可用登录方式，请先为其绑定可用的 SSO 身份");
            }
        }
    }

    private OidcProviderEntity apply(OidcProviderRequestDTO request) {
        if (request == null) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "请求体不能为空");
        }
        OidcProviderEntity provider = new OidcProviderEntity();
        provider.setCode(requireCode(request.code()));
        provider.setDisplayName(requireText(request.displayName(), "displayName"));
        provider.setIssuer(normalizeIssuer(request.issuer()));
        provider.setClientId(requireText(request.clientId(), "clientId"));
        if (request.clientSecret() != null && !request.clientSecret().isBlank()) {
            provider.setClientSecretCipher(secretCipher.encrypt(request.clientSecret()));
        }
        provider.setScopes(request.scopes() == null || request.scopes().isBlank()
                ? DEFAULT_SCOPES : request.scopes().trim());
        provider.setSigningAlgs(signingAlgs(request.signingAlgs()));
        provider.setAllowedEmailDomains(blankToNull(request.allowedEmailDomains()));
        provider.setEnforceForDomains(blankToNull(request.enforceForDomains()));
        provider.setAutoProvision(Boolean.TRUE.equals(request.autoProvision()));
        provider.setEmailLinkMode(request.emailLinkMode() == null || request.emailLinkMode().isBlank()
                ? "manual" : requireOneOf(request.emailLinkMode().trim(), ALLOWED_LINK_MODES, "emailLinkMode"));
        // admin 不允许：V26 里 admin 有通配权限 *，把"能不能当管理员"交给 IdP 的一个字符串等于外包后台授权
        provider.setDefaultRole(request.defaultRole() == null || request.defaultRole().isBlank()
                ? "user" : requireOneOf(request.defaultRole().trim(), ALLOWED_ROLES, "defaultRole"));
        provider.setFetchUserinfo(Boolean.TRUE.equals(request.fetchUserinfo()));
        provider.setEnabled(Boolean.TRUE.equals(request.enabled()));
        provider.setUpdatedAt(Instant.now());
        return provider;
    }

    private String requireCode(String code) {
        String value = requireText(code, "code").toLowerCase(Locale.ROOT);
        if (!value.matches("[a-z0-9][a-z0-9-]{0,39}")) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "code 只能是小写字母、数字与 -，且不超过 40 字符");
        }
        return value;
    }

    /** 规范化：去首尾空白、去尾部 `/`；生产只允许 https，回环地址需显式开发开关（§6.5）。 */
    private String normalizeIssuer(String raw) {
        String issuer = requireText(raw, "issuer").trim();
        while (issuer.endsWith("/")) {
            issuer = issuer.substring(0, issuer.length() - 1);
        }
        URI uri;
        try {
            uri = URI.create(issuer);
        } catch (IllegalArgumentException invalid) {
            throw problem(HttpStatus.BAD_REQUEST, "oidc_issuer_invalid", "issuer 不是合法 URL");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "oidc_issuer_invalid", "issuer 缺少主机名");
        }
        boolean loopback = isLoopbackHost(host);
        if (!"https".equals(scheme) && !("http".equals(scheme) && loopback && allowInsecureIssuer)) {
            throw problem(HttpStatus.BAD_REQUEST, "oidc_issuer_invalid",
                    "issuer 必须是 https；仅回环地址在 allow-insecure-issuer=true 时允许 http");
        }
        return issuer;
    }

    private static boolean isLoopbackHost(String host) {
        String value = host.toLowerCase(Locale.ROOT);
        return value.equals("localhost") || value.equals("127.0.0.1") || value.equals("::1") || value.equals("[::1]");
    }

    private String signingAlgs(String raw) {
        if (raw == null || raw.isBlank()) {
            return "RS256";
        }
        StringBuilder algs = new StringBuilder();
        for (String part : raw.split(",")) {
            String alg = part.trim().toUpperCase(Locale.ROOT);
            if (alg.isEmpty()) {
                continue;
            }
            if (!ALLOWED_ALGS.contains(alg)) {
                throw problem(HttpStatus.BAD_REQUEST, "oidc_signing_alg_invalid", "只支持 RS256/PS256/ES256");
            }
            if (algs.indexOf(alg) < 0) {
                algs.append(algs.isEmpty() ? "" : ",").append(alg);
            }
        }
        return algs.isEmpty() ? "RS256" : algs.toString();
    }

    private static String requireOneOf(String value, Set<String> allowed, String field) {
        if (!allowed.contains(value)) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", field + " 只允许 " + allowed);
        }
        return value;
    }

    private static String requireText(String value, String field) {
        if (value == null || value.isBlank()) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", field + " 不能为空");
        }
        return value.trim();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private String actor() {
        try {
            return currentUser.userId();
        } catch (RuntimeException noSession) {
            return null;
        }
    }

    private static OidcProviderResponseDTO toResponse(OidcProviderEntity provider) {
        return new OidcProviderResponseDTO(
                provider.getId(),
                provider.getCode(),
                provider.getDisplayName(),
                provider.getIssuer(),
                provider.getClientId(),
                provider.getClientSecretCipher() != null && !provider.getClientSecretCipher().isBlank(),
                provider.getScopes(),
                provider.getSigningAlgs(),
                provider.getAllowedEmailDomains(),
                provider.getEnforceForDomains(),
                provider.isAutoProvision(),
                provider.getEmailLinkMode(),
                provider.getDefaultRole(),
                provider.isFetchUserinfo(),
                provider.isEnabled());
    }

    private static ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }
}
