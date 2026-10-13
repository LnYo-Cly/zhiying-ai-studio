package io.github.lnyocly.zhiying.infrastructure.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/**
 * Redis list 承载生成作业信号：LPUSH 投递、BRPOP 阻塞消费，多 worker 竞争天然成立。
 * claim 用 SET NX EX 抢占——同一 taskId 只有一个 worker 执行，崩溃后 TTL 到期
 * 由 rescan 重投接管。
 */
@Component
public class RedisGenerationJobQueue implements GenerationJobQueue {

    private static final String QUEUE_KEY = "zhiying:gen:queue";
    private static final String CLAIM_PREFIX = "zhiying:gen:claim:";

    private final StringRedisTemplate redis;
    private final String workerId = "gen-worker-" + UUID.randomUUID();

    public RedisGenerationJobQueue(StringRedisTemplate redis) {
        this.redis = redis;
    }

    @Override
    public void enqueue(String taskId) {
        redis.opsForList().leftPush(QUEUE_KEY, taskId);
    }

    @Override
    public String take(Duration timeout) throws InterruptedException {
        return redis.opsForList().rightPop(QUEUE_KEY, timeout);
    }

    @Override
    public boolean claim(String taskId, Duration ttl) {
        Boolean acquired = redis.opsForValue()
                .setIfAbsent(CLAIM_PREFIX + taskId, workerId, ttl.toSeconds(), TimeUnit.SECONDS);
        return Boolean.TRUE.equals(acquired);
    }
}
