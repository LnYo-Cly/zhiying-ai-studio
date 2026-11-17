package io.github.lnyocly.zhiying.cases.identity.oidc;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.identity.IAuthCase;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.ExternalAccountRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserCredentialRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.ExternalAccountEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserCredentialEntity;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.trigger.http.identity.AuthController;
import io.github.lnyocly.zhiying.trigger.http.support.ApiExceptionHandler;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup;

/**
 * Y6-PR2 登录方式自助接口（设计 §4.5、§7、§8 负向 12）：契约形状、未登录 401、越权 404、
 * 最后一种登录方式 409、可解除时 204 与审计。
 */
class OidcLoginMethodsCaseTest {

    private static final String USER = "usr_1";
    private static final String EMAIL = "creator@example.test";

    private final UserRepository users = mock(UserRepository.class);
    private final UserCredentialRepository credentials = mock(UserCredentialRepository.class);
    private final ExternalAccountRepository accounts = mock(ExternalAccountRepository.class);
    private final OidcProviderRepository providers = mock(OidcProviderRepository.class);
    private final AuditLogCaseImpl audit = mock(AuditLogCaseImpl.class);
    private final CurrentUserPort currentUser = mock(CurrentUserPort.class);

    private MockMvc mvc;
    private OidcProviderEntity provider;

    @BeforeEach
    void wire() {
        provider = new OidcProviderEntity();
        provider.setId("oidp_corp");
        provider.setCode("corp-sso");
        provider.setDisplayName("企业 SSO");
        provider.setEnabled(true);

        when(currentUser.userId()).thenReturn(USER);
        when(users.findById(USER)).thenReturn(activeUser());
        when(providers.findAll()).thenReturn(List.of(provider));
        when(providers.findEnabled()).thenReturn(List.of(provider));
        when(accounts.findByUserId(USER)).thenReturn(List.of(identity("ext_1", "subject-1")));

        OidcLoginMethodsCaseImpl loginMethods = new OidcLoginMethodsCaseImpl(
                users, credentials, accounts, providers, new SsoEnforcement(providers), audit, currentUser);
        mvc = standaloneSetup(new AuthController(mock(IAuthCase.class), loginMethods, true, List.of(),
                new ObjectMapper()))
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
    }

    /** 契约形状：password / canUnlink / externalAccounts 的五个字段，含可空的 lastLoginAt。 */
    @Test
    void loginMethodsReturnsContractShape() throws Exception {
        when(credentials.findByUserId(USER)).thenReturn(new UserCredentialEntity(USER, "hash", Instant.now()));
        when(accounts.findByUserId(USER)).thenReturn(List.of(
                identity("ext_1", "subject-1"),
                new ExternalAccountEntity("ext_2", provider.getId(), "https://idp.example.test", "subject-2", USER,
                        EMAIL, true, Instant.parse("2026-11-17T08:00:00Z"), Instant.parse("2026-11-18T09:30:00Z"))));

        mvc.perform(get("/api/v1/auth/login-methods"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.password").value(true))
                .andExpect(jsonPath("$.canUnlink").value(true))
                .andExpect(jsonPath("$.externalAccounts[0].id").value("ext_1"))
                .andExpect(jsonPath("$.externalAccounts[0].providerCode").value("corp-sso"))
                .andExpect(jsonPath("$.externalAccounts[0].providerName").value("企业 SSO"))
                .andExpect(jsonPath("$.externalAccounts[0].linkedAt").isNotEmpty())
                .andExpect(jsonPath("$.externalAccounts[1].lastLoginAt").value("2026-11-18T09:30:00Z"));
    }

    /** 契约形状里 lastLoginAt 可以为 null；没有凭证行时 password=false。 */
    @Test
    void loginMethodsReportsNullLastLoginAndMissingPassword() throws Exception {
        mvc.perform(get("/api/v1/auth/login-methods"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.password").value(false))
                .andExpect(jsonPath("$.canUnlink").value(false))
                .andExpect(jsonPath("$.externalAccounts[0].lastLoginAt").value(org.hamcrest.Matchers.nullValue()));
    }

    /** 未登录：用例层拿不到 actor → 401（这两个接口不进匿名白名单）。 */
    @Test
    void loginMethodsWithoutSessionReturns401() throws Exception {
        when(currentUser.userId()).thenThrow(new ApiProblem(
                HttpStatus.UNAUTHORIZED, "auth_token_invalid", "登录态无效或已过期", false));

        mvc.perform(get("/api/v1/auth/login-methods"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().string(containsString("auth_token_invalid")));
    }

    /** 不存在与不属于当前用户都返回 404 identity_external_account_not_found（不做区分）。 */
    @Test
    void unlinkOtherUsersExternalAccountReturns404() throws Exception {
        when(credentials.findByUserId(USER)).thenReturn(new UserCredentialEntity(USER, "hash", Instant.now()));

        mvc.perform(delete("/api/v1/auth/external-accounts/ext_of_someone_else"))
                .andExpect(status().isNotFound())
                .andExpect(content().string(containsString("identity_external_account_not_found")));

        verify(accounts, never()).deleteById(any());
    }

    /** 设计 §8 负向 12：解除最后一种登录方式 → 409。 */
    @Test
    void unlinkLastLoginMethodReturns409() throws Exception {
        mvc.perform(delete("/api/v1/auth/external-accounts/ext_1"))
                .andExpect(status().isConflict())
                .andExpect(content().string(containsString("identity_last_login_method")));

        verify(accounts, never()).deleteById(any());
    }

    /** 有密码且不在强制域时可以解除：204 无响应体，并写 auth.oidc.unlink 审计。 */
    @Test
    void unlinkWithPasswordOutsideEnforcedDomainReturns204AndAudits() throws Exception {
        when(credentials.findByUserId(USER)).thenReturn(new UserCredentialEntity(USER, "hash", Instant.now()));

        mvc.perform(delete("/api/v1/auth/external-accounts/ext_1"))
                .andExpect(status().isNoContent());

        verify(accounts).deleteById("ext_1");
        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, ?>> metadata = ArgumentCaptor.forClass(Map.class);
        verify(audit).record(eq(USER), eq("auth.oidc.unlink"), eq("https://idp.example.test"), eq("success"),
                metadata.capture());
        org.junit.jupiter.api.Assertions.assertEquals("https://idp.example.test", metadata.getValue().get("issuer"));
        org.junit.jupiter.api.Assertions.assertEquals("subject-1", metadata.getValue().get("subject"));
    }

    /**
     * 有凭证行但邮箱域被强制 SSO、且只有一条外部身份 → 409。
     * 这是与设计字面写法不同的一处：设计只看凭证行是否存在（§4.5），会让这类用户再也登不进来。
     */
    @Test
    void unlinkLastExternalIdentityWhenPasswordIsEnforcedReturns409() throws Exception {
        provider.setEnforceForDomains("example.test");
        when(credentials.findByUserId(USER)).thenReturn(new UserCredentialEntity(USER, "hash", Instant.now()));

        mvc.perform(delete("/api/v1/auth/external-accounts/ext_1"))
                .andExpect(status().isConflict())
                .andExpect(content().string(containsString("identity_last_login_method")));

        verify(accounts, never()).deleteById(any());
        verify(audit).record(eq(USER), eq("auth.oidc.unlink"), any(), eq("last_login_method"));
    }

    private UserEntity activeUser() {
        return new UserEntity(USER, EMAIL, EMAIL, "Creator", "active", "user", Instant.now(), Instant.now());
    }

    private ExternalAccountEntity identity(String id, String subject) {
        return new ExternalAccountEntity(id, provider.getId(), "https://idp.example.test", subject, USER,
                EMAIL, true, Instant.parse("2026-11-17T08:00:00Z"), null);
    }
}
