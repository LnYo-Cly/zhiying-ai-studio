package io.github.lnyocly.zhiying.infrastructure.generation.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;

/** Scheduling is harmless when the worker is off: it is @ConditionalOnProperty. */
@Configuration
@EnableConfigurationProperties(GenerationProviderProperties.class)
@EnableScheduling
public class GenerationConfig {

    /** generation 进度事件的 pub/sub 载体；worker 进程发布、API 进程订阅。 */
    @Bean
    public RedisMessageListenerContainer redisMessageListenerContainer(RedisConnectionFactory factory) {
        RedisMessageListenerContainer container = new RedisMessageListenerContainer();
        container.setConnectionFactory(factory);
        return container;
    }

    /** SSE 心跳/清理用的共享调度线程（daemon）。 */
    @Bean(name = "generationEventScheduler", destroyMethod = "shutdown")
    public ScheduledExecutorService generationEventScheduler() {
        return Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "generation-event-scheduler");
            thread.setDaemon(true);
            return thread;
        });
    }
}
