package io.github.lnyocly.zhiying.infrastructure.identity.oidc;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.OidcLoginAttemptStore;
import io.github.lnyocly.zhiying.domain.identity.model.OidcLoginAttempt;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUnavailableException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * 登录事务的 Redis 实现（裁决 #4）：键 `auth:oidc:attempt:{state}`，TTL 600s，读取用 GETDEL 保证一次性。
 * <p>Redis 不可用时抛 {@link OidcUnavailableException}（对外 503 `oidc_unavailable`），
 * 绝不降级成"跳过 state 校验"（§3.2）。CI 没有 Redis，这里只靠代码评审保证，测试用内存替身。
 */
@Component
public class RedisOidcLoginAttemptStore implements OidcLoginAttemptStore {

    static final String KEY_PREFIX = "auth:oidc:attempt:";

    private final StringRedisTemplate redis;
    private final ObjectMapper mapper;

    public RedisOidcLoginAttemptStore(StringRedisTemplate redis, ObjectMapper mapper) {
        this.redis = redis;
        this.mapper = mapper;
    }

    @Override
    public void save(String state, OidcLoginAttempt attempt, Duration ttl) {
        try {
            redis.opsForValue().set(KEY_PREFIX + state, mapper.writeValueAsString(attempt), ttl);
        } catch (Exception unavailable) {
            throw new OidcUnavailableException("oidc attempt store unavailable", unavailable);
        }
    }

    @Override
    public OidcLoginAttempt takeOnce(String state) {
        try {
            String json = redis.opsForValue().getAndDelete(KEY_PREFIX + state);
            return json == null ? null : mapper.readValue(json, OidcLoginAttempt.class);
        } catch (Exception unavailable) {
            throw new OidcUnavailableException("oidc attempt store unavailable", unavailable);
        }
    }
}
