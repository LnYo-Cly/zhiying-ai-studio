package io.github.lnyocly.zhiying.infrastructure.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;

/**
 * Redis pub/sub 进度事件：channel 按任务隔离（zhiying:gen:events:{taskId}），
 * API 进程订阅、worker 进程发布。事件可丢——SSE 断线重连先查终态，不靠事件补齐。
 */
@Component
public class RedisGenerationEventBus implements GenerationEventBus {

    private static final String CHANNEL_PREFIX = "zhiying:gen:events:";

    private final StringRedisTemplate redis;
    private final RedisMessageListenerContainer listenerContainer;

    public RedisGenerationEventBus(StringRedisTemplate redis,
                                   RedisMessageListenerContainer listenerContainer) {
        this.redis = redis;
        this.listenerContainer = listenerContainer;
    }

    @Override
    public void publish(String taskId, String snapshotJson) {
        redis.convertAndSend(CHANNEL_PREFIX + taskId, snapshotJson);
    }

    @Override
    public AutoCloseable subscribe(String taskId, Consumer<String> listener) {
        ChannelTopic topic = new ChannelTopic(CHANNEL_PREFIX + taskId);
        MessageListener delegate = (Message message, byte[] pattern) ->
                listener.accept(new String(message.getBody(), StandardCharsets.UTF_8));
        listenerContainer.addMessageListener(delegate, topic);
        return () -> listenerContainer.removeMessageListener(delegate, topic);
    }
}
