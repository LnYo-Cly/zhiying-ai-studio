package io.github.lnyocly.zhiying.domain.identity.adapter.port;

import io.github.lnyocly.zhiying.domain.identity.model.OidcLoginAttempt;

import java.time.Duration;

/**
 * 一次性登录事务记录（§3.2）。Redis 实现的键为 `auth:oidc:attempt:{state}`，
 * 读取用 GETDEL 保证一次性；不可用时抛 {@code OidcUnavailableException}，不降级。
 */
public interface OidcLoginAttemptStore {

    void save(String state, OidcLoginAttempt attempt, Duration ttl);

    /** 读取并删除；不存在返回 null（含重放）。 */
    OidcLoginAttempt takeOnce(String state);
}
