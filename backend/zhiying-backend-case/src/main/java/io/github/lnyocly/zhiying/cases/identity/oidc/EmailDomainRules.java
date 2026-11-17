package io.github.lnyocly.zhiying.cases.identity.oidc;

import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/**
 * 邮箱域匹配（设计 §4.3 末段、§5.3）：取 `@` 后的**完整主机名**，转小写后与列表项逐字相等。
 * <p>不做后缀匹配——`evil-example.com` 不能匹配 `example.com`。列表为 null/空表示不限制。
 */
final class EmailDomainRules {

    private EmailDomainRules() {
    }

    /** `@` 后的完整主机名（小写）；缺 `@` 或 `@` 后为空时返回 null。 */
    static String host(String email) {
        if (email == null) {
            return null;
        }
        int at = email.lastIndexOf('@');
        if (at <= 0 || at == email.length() - 1) {
            return null;
        }
        return email.substring(at + 1).trim().toLowerCase(Locale.ROOT);
    }

    static Set<String> parse(String domains) {
        if (domains == null || domains.isBlank()) {
            return Set.of();
        }
        Set<String> hosts = new LinkedHashSet<>();
        for (String part : domains.split(",")) {
            String host = part.trim().toLowerCase(Locale.ROOT);
            if (!host.isEmpty()) {
                hosts.add(host);
            }
        }
        return hosts;
    }

    /** 列表为空表示不限制；非空时邮箱必须存在，且主机名逐字命中。 */
    static boolean allows(String domains, String email) {
        Set<String> allowed = parse(domains);
        if (allowed.isEmpty()) {
            return true;
        }
        String host = host(email);
        return host != null && allowed.contains(host);
    }
}
