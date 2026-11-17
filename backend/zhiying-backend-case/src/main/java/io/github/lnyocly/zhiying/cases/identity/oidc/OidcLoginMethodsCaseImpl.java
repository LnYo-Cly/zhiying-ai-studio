package io.github.lnyocly.zhiying.cases.identity.oidc;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.ExternalAccountSummaryResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.LoginMethodsResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.ExternalAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserCredentialRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 登录方式自助接口（设计 §4.5、§7）：列出当前用户的密码状态与外部身份，并解除某一条外部身份。
 * <p>「最后一种登录方式」保护：解除前算 N = (有可用密码 ? 1 : 0) + 外部身份行数，N ≥ 2 才允许。
 * 「可用密码」= 存在凭证行**且**该用户邮箱域没有被强制 SSO——强制域里密码登录会被守卫拒绝，
 * 只看凭证行会让这类用户解除唯一外部身份后再也登不进来。
 */
@Service
public class OidcLoginMethodsCaseImpl {

    private final UserRepository users;
    private final UserCredentialRepository credentials;
    private final ExternalAccountRepository externalAccounts;
    private final OidcProviderRepository providers;
    private final SsoEnforcement ssoEnforcement;
    private final AuditLogCaseImpl audit;
    private final CurrentUserPort currentUser;

    public OidcLoginMethodsCaseImpl(
            UserRepository users,
            UserCredentialRepository credentials,
            ExternalAccountRepository externalAccounts,
            OidcProviderRepository providers,
            SsoEnforcement ssoEnforcement,
            AuditLogCaseImpl audit,
            CurrentUserPort currentUser
    ) {
        this.users = users;
        this.credentials = credentials;
        this.externalAccounts = externalAccounts;
        this.providers = providers;
        this.ssoEnforcement = ssoEnforcement;
        this.audit = audit;
        this.currentUser = currentUser;
    }

    public LoginMethodsResponseDTO methods() {
        UserEntity user = activeUser(currentUser.userId());
        boolean password = credentials.findByUserId(user.getId()) != null;
        List<ExternalAccountEntity> identities = externalAccounts.findByUserId(user.getId());
        Map<String, OidcProviderEntity> providersById = providers.findAll().stream()
                .collect(Collectors.toMap(OidcProviderEntity::getId, Function.identity()));
        List<ExternalAccountSummaryResponseDTO> accounts = identities.stream()
                .map(identity -> summary(identity, providersById.get(identity.getProviderId())))
                .toList();
        return new LoginMethodsResponseDTO(password, loginMethodCount(user, password, identities.size()) >= 2, accounts);
    }

    public void unlink(String externalAccountId) {
        UserEntity user = activeUser(currentUser.userId());
        List<ExternalAccountEntity> identities = externalAccounts.findByUserId(user.getId());
        ExternalAccountEntity target = identities.stream()
                .filter(identity -> identity.getId().equals(externalAccountId))
                .findFirst()
                .orElse(null);
        if (target == null) {
            // 不存在与不属于当前用户不做区分（§4.5）
            throw problem(HttpStatus.NOT_FOUND, "identity_external_account_not_found", "外部身份不存在");
        }
        boolean password = credentials.findByUserId(user.getId()) != null;
        if (loginMethodCount(user, password, identities.size()) < 2) {
            audit.record(user.getId(), "auth.oidc.unlink", target.getIssuer(), "last_login_method");
            throw problem(HttpStatus.CONFLICT, "identity_last_login_method", "至少保留一种登录方式");
        }
        externalAccounts.deleteById(target.getId());
        audit.record(user.getId(), "auth.oidc.unlink", target.getIssuer(), "success",
                Map.of("issuer", target.getIssuer(), "subject", target.getSubject()));
    }

    /** N = (有可用密码 ? 1 : 0) + 外部身份行数。 */
    private int loginMethodCount(UserEntity user, boolean hasCredentialRow, int identityCount) {
        boolean usablePassword = hasCredentialRow && !ssoEnforcement.requiredFor(user.getEmail());
        return identityCount + (usablePassword ? 1 : 0);
    }

    private UserEntity activeUser(String userId) {
        UserEntity user = users.findById(userId);
        if (user == null || !"active".equals(user.getStatus())) {
            throw problem(HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期");
        }
        return user;
    }

    private static ExternalAccountSummaryResponseDTO summary(ExternalAccountEntity identity, OidcProviderEntity provider) {
        return new ExternalAccountSummaryResponseDTO(
                identity.getId(),
                provider.getCode(),
                provider.getDisplayName(),
                iso(identity.getLinkedAt()),
                iso(identity.getLastLoginAt()));
    }

    private static String iso(Instant instant) {
        return instant == null ? null : DateTimeFormatter.ISO_INSTANT.format(instant);
    }

    private static ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }
}
