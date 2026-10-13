package io.github.lnyocly.zhiying.infrastructure.agent.adapter.port;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentSendRateLimitPort;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Redis 固定窗口限流：INCR 计数，首次写建 60s TTL——窗口从首次发送起滚，
 * 到期自动清零。单 key 原子自增，无需排序集。
 */
@Component
public class RedisAgentSendRateLimitAdapter implements AgentSendRateLimitPort {

    /** 每用户每分钟最多发起的 Agent 消息数（单条消息就是一次 LLM 回合+计费）。 */
    private static final int LIMIT_PER_MINUTE = 30;
    private static final Duration WINDOW = Duration.ofSeconds(60);
    private static final String KEY_PREFIX = "zhiying:rate:agent_send:";

    private final StringRedisTemplate redis;

    public RedisAgentSendRateLimitAdapter(StringRedisTemplate redis) {
        this.redis = redis;
    }

    @Override
    public boolean tryAcquire(String userId) {
        String key = KEY_PREFIX + userId;
        Long count = redis.opsForValue().increment(key);
        if (count != null && count == 1L) {
            redis.expire(key, WINDOW);
        }
        return count != null && count <= LIMIT_PER_MINUTE;
    }
}
