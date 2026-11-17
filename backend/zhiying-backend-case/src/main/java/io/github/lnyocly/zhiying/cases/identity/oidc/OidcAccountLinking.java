package io.github.lnyocly.zhiying.cases.identity.oidc;

import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.ExternalAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.OidcIdTokenClaims;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * 首次登录的账号策略（设计 §4.2、§4.3，裁决 #2/#3）：`(issuer, subject)` 未关联时，
 * 邮箱对应的用户已存在就按 {@code email_link_mode=auto} 合并，否则按 {@code auto_provision} 建号；
 * 两条都不满足返回 null，调用方回 {@code account_not_linked}（不新增错误码）。
 * <p>建号必须做全三件事并同生共死：写 {@code identity_user}、**不写** {@code identity_user_credential}、
 * 调 {@code onboardNewUser}。整段在一个事务里。
 */
@Service
public class OidcAccountLinking {

    private final UserRepository users;
    private final ExternalAccountRepository externalAccounts;
    private final CreditCaseImpl creditService;
    private final SubscriptionCaseImpl subscriptionService;
    private final AuditLogCaseImpl audit;

    public OidcAccountLinking(
            UserRepository users,
            ExternalAccountRepository externalAccounts,
            CreditCaseImpl creditService,
            SubscriptionCaseImpl subscriptionService,
            AuditLogCaseImpl audit
    ) {
        this.users = users;
        this.externalAccounts = externalAccounts;
        this.creditService = creditService;
        this.subscriptionService = subscriptionService;
        this.audit = audit;
    }

    /**
     * @return 已关联/新建的用户；null 表示策略拒绝。唯一约束的并发冲突由调用方捕
     *         {@code DuplicateKeyException} 后按未关联处理——事务因此回滚，不做重试。
     */
    @Transactional
    public UserEntity resolve(OidcProviderEntity provider, OidcIdTokenClaims claims) {
        String email = claims.email() == null ? "" : claims.email().trim();
        UserEntity existing = email.isEmpty() ? null : users.findByEmailNormalized(normalizeEmail(email));
        return existing != null ? merge(provider, claims, existing, email) : provision(provider, claims, email);
    }

    private UserEntity merge(OidcProviderEntity provider, OidcIdTokenClaims claims, UserEntity user, String email) {
        if (!"auto".equals(provider.getEmailLinkMode())) {
            return null;
        }
        if (!Boolean.TRUE.equals(claims.emailVerified())) {
            return null;
        }
        if (!"active".equals(user.getStatus())) {
            return null;
        }
        // 已有其它 issuer 的外部身份 → 拒绝，防多 IdP 交叉接管（§4.3 第 3 条）
        if (externalAccounts.countByUserIdAndIssuerNot(user.getId(), provider.getIssuer()) > 0) {
            return null;
        }
        externalAccounts.insert(externalAccount(provider, claims, user.getId(), email));
        audit.record(null, "auth.oidc.autolink", provider.getCode(), "success", metadata(provider, claims));
        return user;
    }

    private UserEntity provision(OidcProviderEntity provider, OidcIdTokenClaims claims, String email) {
        if (!provider.isAutoProvision() || email.isEmpty()) {
            return null;
        }
        // 既没有域名限制、IdP 又没声明确认过邮箱 → 不建号（§4.2）
        if (EmailDomainRules.parse(provider.getAllowedEmailDomains()).isEmpty()
                && !Boolean.TRUE.equals(claims.emailVerified())) {
            return null;
        }
        Instant now = Instant.now();
        UserEntity user = new UserEntity("usr_" + UUID.randomUUID(), email, normalizeEmail(email),
                displayName(claims.name(), email), "active", provider.getDefaultRole(), now, now);
        users.insert(user);
        creditService.onboardNewUser(user.getId(), subscriptionService);
        externalAccounts.insert(externalAccount(provider, claims, user.getId(), email));
        audit.record(null, "auth.oidc.provision", provider.getCode(), "success", metadata(provider, claims));
        return user;
    }

    private static ExternalAccountEntity externalAccount(
            OidcProviderEntity provider, OidcIdTokenClaims claims, String userId, String email) {
        Instant now = Instant.now();
        return new ExternalAccountEntity("ext_" + UUID.randomUUID(), provider.getId(), provider.getIssuer(),
                claims.subject(), userId, email, Boolean.TRUE.equals(claims.emailVerified()), now, now);
    }

    private static Map<String, String> metadata(OidcProviderEntity provider, OidcIdTokenClaims claims) {
        return Map.of(
                "issuer", provider.getIssuer(),
                "subject", claims.subject(),
                "email", claims.email() == null ? "" : claims.email());
    }

    /** 与 {@code AuthCaseImpl.normalizeEmail} 同一套归一化：trim 后转小写。 */
    private static String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    /** 与 {@code AuthCaseImpl.displayName} 一致：`name` claim 优先，缺省取邮箱 `@` 前段。 */
    private static String displayName(String name, String email) {
        if (name != null && !name.isBlank()) {
            return name.trim();
        }
        int at = email.indexOf('@');
        return at > 0 ? email.substring(0, at) : email;
    }
}
