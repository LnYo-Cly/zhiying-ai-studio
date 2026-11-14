package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationBatchRepository;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

/**
 * Y7-PR2 batch rollup. Every terminal item funnels here through
 * {@code GenerationTerminalEffects}; the batch row lock makes exactly one caller
 * observe "all selected current tasks terminal" and deliver the single summary.
 * {@code sweepStale} replays the same function for batches whose wake was lost, so
 * the task rows stay the only source of truth.
 */
@Service
public class GenerationBatchCompletion {

    private static final Logger log = LoggerFactory.getLogger(GenerationBatchCompletion.class);
    private static final Set<String> OPEN = Set.of("queued", "running");
    /** 批已全终态但始终找不到 async wait 时，保持打开重试的最长时间。 */
    static final java.time.Duration ORPHAN_AFTER = java.time.Duration.ofMinutes(10);

    private final GenerationBatchRepository batches;
    private final GenerationTaskRepository tasks;
    private final GenerationBatchSummary summaries;
    private final ObjectMapper objectMapper;
    private final IStudioAgentCase agentCase;
    /** Null only in hand-built unit shapes; then the caller already runs inside a transaction. */
    private final TransactionTemplate transactions;

    public GenerationBatchCompletion(GenerationBatchRepository batches,
                                     GenerationTaskRepository tasks,
                                     GenerationBatchSummary summaries,
                                     ObjectMapper objectMapper,
                                     @Lazy IStudioAgentCase agentCase,
                                     PlatformTransactionManager transactionManager) {
        this.batches = batches;
        this.tasks = tasks;
        this.summaries = summaries;
        this.objectMapper = objectMapper;
        this.agentCase = agentCase;
        this.transactions = transactionManager == null ? null : new TransactionTemplate(transactionManager);
    }

    /**
     * @return true when the task belonged to a batch item (the caller must not wake on
     *         its own taskId); false for a plain single generation task.
     */
    public boolean onItemTerminal(GenerationTask task) {
        GenerationBatchItemEntity item = task == null ? null : batches.findItemByTaskId(task.taskId());
        if (item == null) {
            return false;
        }
        try {
            inTransaction(() -> closeIfComplete(item.getBatchId(), item.getItemIndex(), task));
        } catch (RuntimeException exception) {
            // The batch stays open; the rescan sweep replays the same rollup.
            log.warn("generation batch: rollup failed for {}: {}", item.getBatchId(), exception.toString());
        }
        return true;
    }

    /** Rescan repair: close open batches whose current tasks are all terminal (idempotent). */
    public int sweepStale(int limit) {
        int closed = 0;
        for (GenerationBatchEntity batch : batches.listOpen(limit)) {
            try {
                if (Boolean.TRUE.equals(inTransaction(() ->
                        closeIfComplete(batch.getBatchId(), null, null)))) {
                    closed++;
                }
            } catch (RuntimeException exception) {
                log.warn("generation batch: stale rollup failed for {}: {}",
                        batch.getBatchId(), exception.toString());
            }
        }
        return closed;
    }

    private boolean closeIfComplete(String batchId, Integer itemIndex, GenerationTask terminal) {
        GenerationBatchEntity batch = batches.lockById(batchId);
        if (batch == null) {
            return false;
        }
        Instant now = Instant.now();
        if (itemIndex != null && terminal != null) {
            batches.updateItemStatus(batchId, itemIndex, terminal.status().value(),
                    errorJson(terminal.error()), now);
        }
        if (!OPEN.contains(batch.getStatus())) {
            return false;
        }
        List<GenerationBatchItemEntity> items = batches.listItems(batchId);
        Map<String, GenerationBatchSummary.TaskSnapshot> snapshots = new LinkedHashMap<>();
        for (GenerationBatchItemEntity item : items) {
            if (!item.isSelected()) {
                continue;
            }
            GenerationTask task = item.getCurrentTaskId() == null ? null
                    : tasks.findById(item.getCurrentTaskId()).orElse(null);
            if (task == null || !task.status().isTerminal()) {
                return false;
            }
            snapshots.put(task.taskId(), snapshot(task));
        }
        Map<String, Object> summary = summaries.build(batch, items, snapshots);
        String status = String.valueOf(summary.get("status"));
        // 先投递再关批：wait 可能还没挂上（批准后任务极快终态、续跑回合尚未 park）。
        // 投递落空就保持批打开，交给 rescan 重试；超过 ORPHAN_AFTER 仍无 wait（例如审批被取消）才强制关闭。
        boolean delivered = agentCase == null || agentCase.deliverAsyncOperationResult(batchId, summary);
        if (!delivered && batch.getCreatedAt() != null
                && batch.getCreatedAt().isAfter(now.minus(ORPHAN_AFTER))) {
            return false;
        }
        if (!delivered) {
            log.warn("generation batch: no async wait for {} after {}; closing without wake", batchId, ORPHAN_AFTER);
        }
        return batches.closeBatch(batchId, status, now) > 0;
    }

    private GenerationBatchSummary.TaskSnapshot snapshot(GenerationTask task) {
        List<String> videoUris = task.candidates().stream()
                .map(candidate -> candidate.videoUri())
                .filter(uri -> uri != null && !uri.isBlank())
                .toList();
        GenerationError error = task.error();
        return new GenerationBatchSummary.TaskSnapshot(task.taskId(), task.status().value(), videoUris,
                error == null ? null : error.code(),
                error == null ? null : error.message(),
                error != null && error.retryable());
    }

    private String errorJson(GenerationError error) {
        if (error == null) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(Map.of(
                    "code", error.code() == null ? "" : error.code(),
                    "message", error.message() == null ? "" : error.message(),
                    "retryable", error.retryable()));
        } catch (Exception exception) {
            return null;
        }
    }

    private <T> T inTransaction(Supplier<T> work) {
        return transactions == null ? work.get() : transactions.execute(status -> work.get());
    }
}
