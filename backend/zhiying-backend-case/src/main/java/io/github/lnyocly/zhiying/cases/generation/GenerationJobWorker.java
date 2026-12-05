package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.agent.serial.ISerialTaskCase;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 独立 worker 的消费面：BLPOP 取任务 id → claim 抢占 → 池内跑到终态。
 * 进程内只负责执行；API 进程把 zhiying.generation.worker.enabled=false 即可纯编排。
 * rescan 把 DB 里仍 pending 的行重投进队列，兜住消息丢失与 worker 崩溃。
 */
@Component
@ConditionalOnProperty(prefix = "zhiying.generation.worker", name = "enabled", havingValue = "true")
public class GenerationJobWorker implements SmartLifecycle {
    private static final Logger log = LoggerFactory.getLogger(GenerationJobWorker.class);

    private final GenerationTaskRepository repository;
    private final GenerationJobQueue jobQueue;
    private final GenerationTaskExecutor executor;
    private final FeatureFlagCaseImpl featureFlags;
    private final IStudioAgentCase agentCase;
    private final GenerationBillingReconciler billingReconciler;
    private final int concurrency;
    private final long pollIntervalMs;
    private final int takeTimeoutSeconds;
    private final int batchSize;
    private final int maxAgeMinutes;

    private final AtomicBoolean running = new AtomicBoolean(false);
    private Thread consumerThread;
    private ExecutorService pool;
    private Semaphore permits;
    /** P2 season crash-window repair; setter + lazy (the serial case reads generation rows). */
    private ISerialTaskCase serialTasks;
    /** Y7-PR2 batch stale rollup; setter + lazy (same read-direction cycle as the serial case). */
    private io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchCompletion batchCompletion;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void serialTasks(@org.springframework.context.annotation.Lazy ISerialTaskCase serialTasks) {
        this.serialTasks = serialTasks;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void batchCompletion(@org.springframework.context.annotation.Lazy
                         io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchCompletion batchCompletion) {
        this.batchCompletion = batchCompletion;
    }

    public GenerationJobWorker(
            GenerationTaskRepository repository,
            GenerationJobQueue jobQueue,
            GenerationTaskExecutor executor,
            FeatureFlagCaseImpl featureFlags,
            IStudioAgentCase agentCase,
            GenerationBillingReconciler billingReconciler,
            @Value("${zhiying.generation.worker.concurrency:2}") int concurrency,
            @Value("${zhiying.generation.worker.poll-interval-ms:5000}") long pollIntervalMs,
            @Value("${zhiying.generation.worker.take-timeout-seconds:5}") int takeTimeoutSeconds,
            @Value("${zhiying.generation.worker.batch-size:10}") int batchSize,
            @Value("${zhiying.generation.worker.max-age-minutes:30}") int maxAgeMinutes
    ) {
        this.repository = repository;
        this.jobQueue = jobQueue;
        this.executor = executor;
        this.featureFlags = featureFlags;
        this.agentCase = agentCase;
        this.billingReconciler = billingReconciler;
        this.concurrency = concurrency;
        this.pollIntervalMs = pollIntervalMs;
        this.takeTimeoutSeconds = takeTimeoutSeconds;
        this.batchSize = batchSize;
        this.maxAgeMinutes = maxAgeMinutes;
    }

    @Override
    public void start() {
        if (!running.compareAndSet(false, true)) return;
        // JDK 25 虚拟线程执行器 + 有界信号量：兼顾 I/O 轮询轻量并发与按 concurrency 的背压控制，
        // 满载时在出队前阻塞，避免单副本把待执行任务提前拉入本地内存队列。
        permits = new Semaphore(Math.max(1, concurrency));
        pool = Executors.newThreadPerTaskExecutor(Thread.ofVirtual().name("generation-job-exec-", 1).factory());
        // 消费线程非 daemon：worker-only 进程（spring.main.web-application-type=none）没有
        // Web 线程，靠它保活；stop() 会置 running=false 并 interrupt，正常关停不会挂住 JVM。
        consumerThread = new Thread(this::consumeLoop, "generation-job-consumer");
        consumerThread.start();
    }

    @Override
    public void stop() {
        running.set(false);
        if (consumerThread != null) consumerThread.interrupt();
        if (pool != null) pool.shutdownNow();
    }

    @Override
    public boolean isRunning() {
        return running.get();
    }

    /** 崩溃恢复 + 丢失消息兜底：DB pending 行重投队列，claim 挡重复执行。 */
    @Scheduled(fixedDelayString = "${zhiying.generation.worker.rescan-interval-ms:30000}")
    public void rescan() {
        if (!running.get()) return;
        if (!featureFlags.enabled(FeatureFlagCaseImpl.GENERATION_API)) return;
        try {
            for (GenerationTask task : repository.findPending(batchSize)) {
                jobQueue.enqueue(task.taskId());
            }
        } catch (Exception exception) {
            log.warn("generation worker: rescan failed: {}", exception.toString());
        }
        // Zombie sweep (H4): reconcile agent runs stranded between wait delivery and resume.
        try {
            int swept = agentCase.sweepStaleRuns();
            if (swept > 0) {
                log.info("generation worker: agent sweep reconciled {} stale run(s)", swept);
            }
        } catch (Exception exception) {
            log.warn("generation worker: agent sweep failed: {}", exception.toString());
        }
        // Y7-PR0 冻结对账：终态 task 的冻结预留若行内 settle/refund 失败，这里幂等重放。
        try {
            int reconciled = billingReconciler.reconcile();
            if (reconciled > 0) {
                log.info("generation worker: billing reconcile replayed {} frozen reservation(s)", reconciled);
            }
        } catch (Exception exception) {
            log.warn("generation worker: billing reconcile failed: {}", exception.toString());
        }
        // Y7-PR2 批 stale 收口：task 全终态但批没收口（唤醒丢失）时按 task 终态补收口，幂等。
        if (batchCompletion != null) {
            try {
                int closed = batchCompletion.sweepStale(batchSize);
                if (closed > 0) {
                    log.info("generation worker: batch sweep closed {} stale batch(es)", closed);
                }
            } catch (Exception exception) {
                log.warn("generation worker: batch sweep failed: {}", exception.toString());
            }
        }
        // Season repair (P2): an episode that went all-terminal while the process
        // was down never got its rollup; re-apply it (idempotent).
        if (serialTasks != null) {
            try {
                int repaired = serialTasks.recover();
                if (repaired > 0) {
                    log.info("generation worker: season sweep repaired {} episode(s)", repaired);
                }
            } catch (Exception exception) {
                log.warn("generation worker: season sweep failed: {}", exception.toString());
            }
        }
    }

    private void consumeLoop() {
        while (running.get()) {
            try {
                permits.acquire();
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return;
            }
            String taskId;
            try {
                taskId = jobQueue.take(Duration.ofSeconds(takeTimeoutSeconds));
            } catch (InterruptedException interrupted) {
                permits.release();
                Thread.currentThread().interrupt();
                return;
            } catch (Exception exception) {
                permits.release();
                log.warn("generation worker: queue take failed: {}", exception.toString());
                sleepQuietly(pollIntervalMs);
                continue;
            }
            if (taskId == null) {
                permits.release();
                continue;
            }
            try {
                pool.execute(() -> {
                    try {
                        runJob(taskId);
                    } finally {
                        permits.release();
                    }
                });
            } catch (RuntimeException exception) {
                permits.release();
                throw exception;
            }
        }
    }

    /**
     * 单任务生命周期：claim 抢占 → reload → advance → 终态出环；取消经 DB 行终止循环。
     * claim 在执行开始时拿而非出队时：TTL 只覆盖真实执行窗口，积压任务在池队列里排队
     * 不吃 TTL，避免 claim 过期后被 rescan 重投、同一任务被并发执行（重复 submit）。
     */
    private void runJob(String taskId) {
        if (!jobQueue.claim(taskId, Duration.ofMinutes((long) maxAgeMinutes + 5))) return;
        while (running.get()) {
            GenerationTask task;
            try {
                task = repository.findById(taskId).orElse(null);
            } catch (Exception exception) {
                log.warn("generation worker: cannot reload {}: {}", taskId, exception.toString());
                sleepQuietly(pollIntervalMs);
                continue;
            }
            if (task == null) return;
            try {
                // 终态行也过一次 advance：CANCELLED 在 executor 头部幂等退款后直接返回。
                task = executor.advance(task, maxAgeMinutes);
            } catch (Exception exception) {
                log.warn("generation worker: task {} advance failed: {}", taskId, exception.toString());
            }
            if (task.status().isTerminal()) return;
            sleepQuietly(pollIntervalMs);
        }
    }

    private void sleepQuietly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
    }
}
