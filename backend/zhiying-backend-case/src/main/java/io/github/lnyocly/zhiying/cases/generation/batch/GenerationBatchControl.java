package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.generation.GenerationCreation;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationBatchRepository;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Y7-PR2 board API (§5.2): aggregate view, per-item cancel and per-item retry.
 * Non-owners get 404 on every entry so the endpoint never reveals that a batch
 * exists. Cancels reuse {@code GenerationTaskCaseImpl.cancel} (settle succeeded /
 * refund the actual terminal state); retry mints a fresh task + freeze and keeps
 * the previous attempt row.
 */
@Service
public class GenerationBatchControl {

    private static final Set<String> OPEN = Set.of("queued", "running");

    private final GenerationBatchRepository batches;
    private final GenerationTaskRepository tasks;
    private final GenerationTaskCaseImpl generationTasks;
    private final GenerationBatchPreflight preflight;
    private final GenerationJobQueue queue;
    private final CurrentUserPort currentUser;
    private final AssetRepository assets;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactions;

    public GenerationBatchControl(GenerationBatchRepository batches,
                                  GenerationTaskRepository tasks,
                                  GenerationTaskCaseImpl generationTasks,
                                  GenerationBatchPreflight preflight,
                                  GenerationJobQueue queue,
                                  CurrentUserPort currentUser,
                                  AssetRepository assets,
                                  ObjectMapper objectMapper,
                                  PlatformTransactionManager transactionManager) {
        this.batches = batches;
        this.tasks = tasks;
        this.generationTasks = generationTasks;
        this.preflight = preflight;
        this.queue = queue;
        this.currentUser = currentUser;
        this.assets = assets;
        this.objectMapper = objectMapper;
        this.transactions = transactionManager == null ? null : new TransactionTemplate(transactionManager);
    }

    public Map<String, Object> detail(String batchId) {
        return view(requireOwned(batchId));
    }

    /**
     * 看板刷新/切回会话的恢复入口：按会话回查本人最近一批。没有会话、没有批都走
     * 同一个 404（与 {@link #detail} 同口径，不向非属主暴露存在性）。
     */
    public Map<String, Object> latestForSession(String sessionId) {
        GenerationBatchEntity batch = sessionId == null || sessionId.isBlank()
                ? null : batches.findLatestBySession(sessionId, currentUser.userId());
        if (batch == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "GENERATION_BATCH_NOT_FOUND",
                    "generation batch not found", false);
        }
        return view(batch);
    }

    /**
     * Cancel every unfinished item through the existing single cancel path: a
     * succeeded item settles (no clawback), an unfinished one refunds on its actual
     * terminal state. Each cancel rolls the batch up through the same completion.
     */
    public Map<String, Object> cancel(String batchId) {
        GenerationBatchEntity batch = requireOwned(batchId);
        if (!OPEN.contains(batch.getStatus())) {
            return view(batch);
        }
        for (GenerationBatchItemEntity item : batches.listItems(batchId)) {
            if (!item.isSelected() || item.getCurrentTaskId() == null) {
                continue;
            }
            GenerationTask task = tasks.findById(item.getCurrentTaskId()).orElse(null);
            if (task != null && !task.status().isTerminal()) {
                generationTasks.cancel(item.getCurrentTaskId());
            }
        }
        return detail(batchId);
    }

    /** Retry one failed item while the batch is still open; the old task row stays for audit. */
    public Map<String, Object> retry(String batchId, int index) {
        return inTransaction(() -> {
            GenerationBatchEntity batch = lockOwned(batchId);
            if (!OPEN.contains(batch.getStatus())) {
                throw new ApiProblem(HttpStatus.CONFLICT, "GENERATION_BATCH_CLOSED",
                        "generation batch already closed; start a new generation request", false);
            }
            GenerationBatchItemEntity item = batches.listItems(batchId).stream()
                    .filter(candidate -> candidate.getItemIndex() == index)
                    .findFirst().orElse(null);
            if (item == null) {
                throw new ApiProblem(HttpStatus.NOT_FOUND, "GENERATION_BATCH_ITEM_NOT_FOUND",
                        "generation batch item not found", false);
            }
            if (!item.isSelected() || !"failed".equals(item.getStatus())) {
                throw new ApiProblem(HttpStatus.CONFLICT, "GENERATION_BATCH_ITEM_NOT_FAILED",
                        "only a failed item can be retried", false);
            }
            Map<String, Object> request = readJson(item.getEffectiveRequestJson());
            List<String> referenceIds = stringList(request.get("referenceAssetIds"));
            Map<String, Object> spec = map(request.get("spec"));
            String intentKey = batch.getSessionId() + ":" + batch.getApprovalWaitId()
                    + ":i" + index + ":retry:" + UUID.randomUUID().toString().replace("-", "");
            GenerationCreation creation = generationTasks.createFromAgentIntentForBatch(
                    batch.getWorkspaceId(), text(request.get("modelId")), text(request.get("prompt")),
                    spec, preflight.referencesFor(batch.getOwnerUserId(), batch.getProjectId(),
                            referenceItem(index, request, referenceIds)),
                    intentKey, false);
            Instant now = Instant.now();
            batches.updateItemRetry(batchId, index, creation.task().taskId(), "queued", now);
            if (!creation.reused()) {
                afterCommit(List.of(creation.task().taskId()));
            }
            return view(requireOwned(batchId));
        });
    }

    private GenerationBatchEntity requireOwned(String batchId) {
        GenerationBatchEntity batch = batches.findById(batchId);
        if (batch == null || !currentUser.userId().equals(batch.getOwnerUserId())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "GENERATION_BATCH_NOT_FOUND",
                    "generation batch not found", false);
        }
        return batch;
    }

    private GenerationBatchEntity lockOwned(String batchId) {
        GenerationBatchEntity batch = batches.lockById(batchId);
        if (batch == null || !currentUser.userId().equals(batch.getOwnerUserId())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "GENERATION_BATCH_NOT_FOUND",
                    "generation batch not found", false);
        }
        return batch;
    }

    private Map<String, Object> view(GenerationBatchEntity batch) {
        Map<String, String> assetIdsByUri = assetIdsByUri(batch);
        List<Map<String, Object>> items = new ArrayList<>();
        for (GenerationBatchItemEntity item : batches.listItems(batch.getBatchId())) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("index", item.getItemIndex());
            out.put("selected", item.isSelected());
            out.put("status", item.getStatus());
            out.put("taskId", item.getCurrentTaskId());
            out.put("reused", item.isReused());
            Map<String, Object> request = readJson(item.getEffectiveRequestJson());
            out.put("modelId", request.get("modelId"));
            out.put("spec", request.get("spec"));
            if (item.getCurrentTaskId() != null) {
                tasks.findById(item.getCurrentTaskId())
                        .ifPresent(task -> out.put("task", taskView(task, assetIdsByUri)));
            }
            items.add(out);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("batchId", batch.getBatchId());
        out.put("status", batch.getStatus());
        out.put("approvalWaitId", batch.getApprovalWaitId());
        out.put("itemCount", batch.getItemCount());
        out.put("selectedCount", batch.getSelectedCount());
        out.put("totalCredits", batch.getTotalCredits());
        out.put("createdAt", batch.getCreatedAt());
        out.put("updatedAt", batch.getUpdatedAt());
        out.put("items", items);
        return out;
    }

    private Map<String, Object> taskView(GenerationTask task, Map<String, String> assetIdsByUri) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("taskId", task.taskId());
        out.put("status", task.status().value());
        List<String> assetIds = new ArrayList<>();
        task.candidates().forEach(candidate -> {
            String assetId = candidate.videoUri() == null ? null : assetIdsByUri.get(candidate.videoUri());
            if (assetId != null && !assetIds.contains(assetId)) {
                assetIds.add(assetId);
            }
        });
        out.put("assetIds", assetIds);
        if (task.error() != null) {
            Map<String, Object> error = new LinkedHashMap<>();
            error.put("code", task.error().code());
            error.put("message", task.error().message());
            error.put("retryable", task.error().retryable());
            out.put("error", error);
        }
        return out;
    }

    private Map<String, String> assetIdsByUri(GenerationBatchEntity batch) {
        Map<String, String> byUri = new LinkedHashMap<>();
        if (assets == null || batch.getProjectId() == null || batch.getOwnerUserId() == null) {
            return byUri;
        }
        for (AssetEntity asset : assets.listByProject(batch.getProjectId(), batch.getOwnerUserId())) {
            if (asset.getStorageUri() != null && asset.getId() != null) {
                byUri.putIfAbsent(asset.getStorageUri(), asset.getId());
            }
        }
        return byUri;
    }

    private static io.github.lnyocly.zhiying.domain.generation.model.GenerationBatchRequest.Item referenceItem(
            int index, Map<String, Object> request, List<String> referenceIds) {
        return new io.github.lnyocly.zhiying.domain.generation.model.GenerationBatchRequest.Item(
                index, text(request.get("modality")), text(request.get("modelId")),
                text(request.get("prompt")), map(request.get("spec")), 1, referenceIds, null);
    }

    private void afterCommit(List<String> taskIds) {
        if (taskIds.isEmpty()) {
            return;
        }
        Runnable enqueue = () -> taskIds.forEach(queue::enqueue);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    enqueue.run();
                }
            });
        } else {
            enqueue.run();
        }
    }

    private Map<String, Object> readJson(String raw) {
        if (raw == null || raw.isBlank()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(raw, new TypeReference<Map<String, Object>>() {
            });
        } catch (Exception exception) {
            return Map.of();
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object raw) {
        return raw instanceof Map<?, ?> value ? (Map<String, Object>) value : Map.of();
    }

    private static List<String> stringList(Object raw) {
        if (!(raw instanceof List<?> values)) {
            return List.of();
        }
        List<String> out = new ArrayList<>();
        for (Object value : values) {
            if (value != null) {
                out.add(String.valueOf(value));
            }
        }
        return List.copyOf(out);
    }

    private static String text(Object value) {
        return value == null || String.valueOf(value).isBlank() ? null : String.valueOf(value);
    }

    private <T> T inTransaction(Supplier<T> work) {
        return transactions == null ? work.get() : transactions.execute(status -> work.get());
    }
}
