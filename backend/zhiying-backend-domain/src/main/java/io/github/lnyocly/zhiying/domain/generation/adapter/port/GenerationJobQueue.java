package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import java.time.Duration;

/**
 * 生成作业队列端口：把任务 id 投递给独立 worker 消费。
 * 队列只做"唤醒 + 跨实例抢占"信号；任务真源仍是 generation_task 行，
 * 崩溃恢复由消费侧 rescan + claim 兜底，消息可丢可重。
 */
public interface GenerationJobQueue {

    /** 投递一个待执行任务 id；同 id 重复投递是安全的（claim 去重）。 */
    void enqueue(String taskId);

    /** 阻塞取一个任务 id；超时返回 null。实现必须支持多消费者竞争。 */
    String take(Duration timeout) throws InterruptedException;

    /**
     * 抢占某任务的执行权：成功表示本调用方独占执行直到 ttl 到期。
     * 已持有/未到期返回 false——重复消息与崩溃重投都靠它挡住。
     */
    boolean claim(String taskId, Duration ttl);
}
