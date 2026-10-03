package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import java.util.function.Consumer;

/**
 * 生成任务进度事件总线：worker 侧 publish、API 侧 subscribe 推给 SSE。
 * 事件载荷是 generation-task.v1 快照 JSON；事件可以丢——断线重连
 * 始终先查任务终态再挂监听，订阅只负责在线期间的增量推送。
 */
public interface GenerationEventBus {

    void publish(String taskId, String snapshotJson);

    /** 订阅单个任务的后续事件；返回句柄，close 后停止投递。 */
    AutoCloseable subscribe(String taskId, Consumer<String> listener);
}
