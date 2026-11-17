package io.github.lnyocly.zhiying.cases.identity.oidc;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 强制 SSO 的域匹配规则（设计 §5.3）：完整主机名、小写、逐字相等，不做后缀匹配；
 * 只统计 {@code enabled=true} 的提供方（实现补充）。
 */
class SsoEnforcementTest {

    @Test
    void requiresSsoForExactHostOnly() {
        SsoEnforcement enforcement = new SsoEnforcement(providers(provider("example.com", true)));

        assertTrue(enforcement.requiredFor("creator@example.com"));
        assertTrue(enforcement.requiredFor("creator@Example.COM"));
        assertFalse(enforcement.requiredFor("creator@evil-example.com"), "后缀匹配会让 evil-example.com 绕过域隔离");
        assertFalse(enforcement.requiredFor("creator@sub.example.com"));
        assertFalse(enforcement.requiredFor("creator@other.test"));
    }

    @Test
    void matchesAnyHostInCommaSeparatedList() {
        SsoEnforcement enforcement = new SsoEnforcement(providers(provider("corp.test, example.com", true)));

        assertTrue(enforcement.requiredFor("creator@corp.test"));
        assertTrue(enforcement.requiredFor("creator@example.com"));
    }

    @Test
    void emptyEnforceListMeansNoEnforcement() {
        SsoEnforcement enforcement = new SsoEnforcement(providers(provider(null, true)));

        assertFalse(enforcement.requiredFor("creator@example.com"));
    }

    /** 停用提供方不强制任何域：否则停用一个提供方会把该域用户全部锁在门外。 */
    @Test
    void disabledProviderDoesNotEnforce() {
        SsoEnforcement enforcement = new SsoEnforcement(providers(provider("example.com", false)));

        assertFalse(enforcement.requiredFor("creator@example.com"));
    }

    @Test
    void emailWithoutHostIsNotEnforced() {
        SsoEnforcement enforcement = new SsoEnforcement(providers(provider("example.com", true)));

        assertFalse(enforcement.requiredFor(null));
        assertFalse(enforcement.requiredFor("creator"));
        assertFalse(enforcement.requiredFor("creator@"));
    }

    private static OidcProviderEntity provider(String enforceForDomains, boolean enabled) {
        OidcProviderEntity provider = new OidcProviderEntity();
        provider.setId("oidp_" + enforceForDomains);
        provider.setCode("corp");
        provider.setEnforceForDomains(enforceForDomains);
        provider.setEnabled(enabled);
        return provider;
    }

    private static OidcProviderRepository providers(OidcProviderEntity... rows) {
        List<OidcProviderEntity> all = new ArrayList<>(List.of(rows));
        return new OidcProviderRepository() {
            public List<OidcProviderEntity> findAll() { return all; }
            public List<OidcProviderEntity> findEnabled() {
                return all.stream().filter(OidcProviderEntity::isEnabled).toList();
            }
            public OidcProviderEntity findById(String id) { return null; }
            public OidcProviderEntity findByCode(String code) { return null; }
            public OidcProviderEntity findEnabledByCode(String code) { return null; }
            public int insert(OidcProviderEntity provider) { all.add(provider); return 1; }
            public int update(OidcProviderEntity provider) { return 1; }
            public int deleteById(String id) { return 1; }
        };
    }
}
