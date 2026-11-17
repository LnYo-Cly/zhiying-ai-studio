package io.github.lnyocly.zhiying.cases.identity.oidc;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.OidcProviderRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.OidcProviderEntity;
import org.springframework.stereotype.Service;

/**
 * 强制 SSO 守卫（设计 §4.4 第 2 条、§5.3，裁决 #9/#13）：给定邮箱，判断它的域是否被某个提供方的
 * {@code enforce_for_domains} 覆盖。域的比较规则同 {@link EmailDomainRules}。
 * <p>只统计 {@code enabled=true} 的提供方——实现补充：停用的提供方不能强制任何域，否则停用一个提供方
 * 就会把该域的用户全部锁在门外。
 */
@Service
public class SsoEnforcement {

    private final OidcProviderRepository providers;

    public SsoEnforcement(OidcProviderRepository providers) {
        this.providers = providers;
    }

    public boolean requiredFor(String email) {
        String host = EmailDomainRules.host(email);
        if (host == null) {
            return false;
        }
        for (OidcProviderEntity provider : providers.findEnabled()) {
            if (EmailDomainRules.parse(provider.getEnforceForDomains()).contains(host)) {
                return true;
            }
        }
        return false;
    }
}
