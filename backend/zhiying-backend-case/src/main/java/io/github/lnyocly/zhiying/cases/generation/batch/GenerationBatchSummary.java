package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Y7-PR2 tool-result contract for a finished batch (§3.6): one compact summary per
 * approval, not one wake per item. The batch case uses it for the synchronous
 * all-reused path; the completion service uses it for the worker-delivered path,
 * so both sources serialize the same shape.
 */
@Component
public class GenerationBatchSummary {

    private final ObjectMapper objectMapper;
    private final AssetRepository assets;

    public GenerationBatchSummary(ObjectMapper objectMapper, AssetRepository assets) {
        this.objectMapper = objectMapper;
        this.assets = assets;
    }

    /** The facts the summary needs from one generation task (status + produced objects + error). */
    public record TaskSnapshot(String taskId, String status, List<String> videoUris,
                               String errorCode, String errorMessage, boolean retryable) {
    }

    public Map<String, Object> build(GenerationBatchEntity batch, List<GenerationBatchItemEntity> items,
                                     Map<String, TaskSnapshot> tasks) {
        List<GenerationBatchItemEntity> approved = items.stream()
                .filter(GenerationBatchItemEntity::isSelected)
                .toList();
        Map<String, String> assetIdsByUri = assetIds(batch);
        int succeeded = 0;
        int failed = 0;
        int cancelled = 0;
        List<Map<String, Object>> summarized = new ArrayList<>();
        for (GenerationBatchItemEntity item : approved) {
            TaskSnapshot task = item.getCurrentTaskId() == null ? null : tasks.get(item.getCurrentTaskId());
            String status = task == null ? "failed" : task.status();
            if ("succeeded".equals(status)) {
                succeeded++;
            } else if ("cancelled".equals(status)) {
                cancelled++;
            } else {
                failed++;
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("index", item.getItemIndex());
            out.put("taskId", item.getCurrentTaskId());
            out.put("status", status);
            if (task != null && "succeeded".equals(status)) {
                out.put("assetIds", assetIds(task, assetIdsByUri));
            }
            if ("failed".equals(status)) {
                Map<String, Object> error = new LinkedHashMap<>();
                error.put("code", task == null || task.errorCode() == null
                        ? "generation_task_missing" : task.errorCode());
                error.put("message", task == null || task.errorMessage() == null
                        ? "the batch item has no task row" : task.errorMessage());
                error.put("retryable", task != null && task.retryable());
                out.put("error", error);
            }
            Map<String, Object> overrides = overrides(item.getOverridesJson());
            if (!overrides.isEmpty()) {
                out.put("overrides", overrides);
            }
            if (item.isReused()) {
                out.put("reused", true);
            }
            summarized.add(out);
        }
        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("requested", batch.getItemCount());
        counts.put("approved", batch.getSelectedCount());
        counts.put("succeeded", succeeded);
        counts.put("failed", failed);
        counts.put("cancelled", cancelled);
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("ok", true);
        summary.put("status", status(approved.size(), succeeded, failed, cancelled));
        summary.put("batchId", batch.getBatchId());
        summary.put("summary", counts);
        summary.put("items", summarized);
        return summary;
    }

    /** §3.3 batch status from the terminal item counts (all items terminal when called). */
    public static String status(int selected, int succeeded, int failed, int cancelled) {
        if (succeeded == selected && selected > 0) {
            return "succeeded";
        }
        if (succeeded > 0) {
            return "partial";
        }
        if (cancelled == selected && selected > 0) {
            return "cancelled";
        }
        if (failed == selected && selected > 0) {
            return "failed";
        }
        return "failed";
    }

    private List<String> assetIds(TaskSnapshot task, Map<String, String> assetIdsByUri) {
        List<String> ids = new ArrayList<>();
        for (String uri : task.videoUris()) {
            String assetId = assetIdsByUri.get(uri);
            if (assetId != null && !ids.contains(assetId)) {
                ids.add(assetId);
            }
        }
        return ids;
    }

    /** Generated assets address their bytes by storage uri, which the task candidate also carries. */
    private Map<String, String> assetIds(GenerationBatchEntity batch) {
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

    /** Stored diff is [{index, fields, from:{field:value}, to:{field:value}}] → {field:{from,to}}. */
    private Map<String, Object> overrides(String overridesJson) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (overridesJson == null || overridesJson.isBlank()) {
            return out;
        }
        try {
            List<Map<String, Object>> changes = objectMapper.readValue(overridesJson,
                    new TypeReference<List<Map<String, Object>>>() {
                    });
            for (Map<String, Object> change : changes) {
                Object from = change.get("from");
                Object to = change.get("to");
                if (!(from instanceof Map<?, ?> fromMap) || !(to instanceof Map<?, ?> toMap)) {
                    continue;
                }
                for (Object field : fromMap.keySet()) {
                    Map<String, Object> values = new LinkedHashMap<>();
                    values.put("from", fromMap.get(field));
                    values.put("to", toMap.get(field));
                    out.put(String.valueOf(field), values);
                }
            }
        } catch (Exception ignored) {
            return Map.of();
        }
        return out;
    }
}
