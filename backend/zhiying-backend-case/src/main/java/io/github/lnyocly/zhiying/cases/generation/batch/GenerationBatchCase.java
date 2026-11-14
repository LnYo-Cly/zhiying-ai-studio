package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalItemRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalQuoteRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.generation.GenerationCreation;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskViews;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationBatchRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationBatchRequest;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Generation batch quote + approval transaction.
 *
 * <p>The approval transaction creates one {@code generation_task} per selected
 * item and freezes each via the existing creation path. Queueing is deferred to
 * after commit. Any item failure propagates, so the caller's transaction rolls
 * back task rows and {@code gen_freeze} rows together.
 */
@Service
public class GenerationBatchCase {

    private final GenerationTaskCaseImpl tasks;
    private final GenerationBatchRepository batches;
    private final GenerationBatchPreflight preflight;
    private final GenerationJobQueue queue;
    private final ObjectMapper objectMapper;

    public GenerationBatchCase(GenerationTaskCaseImpl tasks, GenerationBatchRepository batches,
                               GenerationBatchPreflight preflight, GenerationJobQueue queue,
                               ObjectMapper objectMapper) {
        this.tasks = tasks;
        this.batches = batches;
        this.preflight = preflight;
        this.queue = queue;
        this.objectMapper = objectMapper;
    }

    public Map<String, Object> quote(AgentSessionEntity session, String waitId,
                                     Map<String, Object> arguments, ApprovalQuoteRequestDTO request) {
        GenerationBatchRequest.Parsed parsed = GenerationBatchRequest.parse(arguments);
        requireStructure(parsed);
        List<MergedItem> merged = merge(parsed, request == null ? List.of() : request.items());
        GenerationBatchRequest.Parsed selected = selected(merged);
        GenerationBatchPreflight.Check check = preflight.check(
                session.getUserId(), projectId(session), selected);
        if (!check.errors().isEmpty()) {
            throw preflightProblem(check.errors());
        }
        List<Map<String, Object>> quoteItems = new ArrayList<>();
        for (MergedItem item : merged) {
            int cost = preflight.check(session.getUserId(), projectId(session),
                    one(item.effective())).totalCredits();
            quoteItems.add(Map.of(
                    "index", item.effective().index(),
                    "selected", item.selected(),
                    "modelId", item.effective().modelId(),
                    "spec", item.effective().spec(),
                    "count", item.effective().count(),
                    "estimatedCredits", cost));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("waitId", waitId);
        out.put("quoteId", "quote_" + UUID.randomUUID().toString().replace("-", ""));
        out.put("expiresAt", Instant.now().plusSeconds(300));
        out.put("items", quoteItems);
        out.put("totalCredits", check.totalCredits());
        out.put("balance", check.balance());
        out.put("warnings", check.warnings());
        return out;
    }

    /** Runs inside the approval transaction; callers close the wait after this returns. */
    @org.springframework.transaction.annotation.Transactional
    public Outcome execute(AgentSessionEntity session, String waitId, Map<String, Object> arguments,
                           ApprovalDecisionRequestDTO request, String intentBase) {
        GenerationBatchRequest.Parsed parsed = GenerationBatchRequest.parse(arguments);
        requireStructure(parsed);
        List<MergedItem> merged = merge(parsed, request == null ? List.of() : request.items());
        List<MergedItem> selected = merged.stream().filter(MergedItem::selected).toList();
        if (selected.isEmpty()) {
            return new Outcome(false, null, List.of(), null, null, null, null, Map.of());
        }
        GenerationBatchRequest.Parsed selectedBatch = selected(merged);
        GenerationBatchPreflight.Check check = preflight.check(
                session.getUserId(), projectId(session), selectedBatch);
        if (!check.errors().isEmpty()) {
            throw preflightProblem(check.errors());
        }
        GenerationBatchEntity existing = batches.findByApprovalWaitId(waitId);
        if (existing != null) {
            return replay(existing);
        }
        // The legacy no-edit single path keeps its exact pre-batch shape and enqueue timing.
        boolean legacySingle = parsed.legacy() && selected.size() == 1 && selected.get(0).overrides().isEmpty();
        if (legacySingle) {
            GenerationBatchRequest.Item item = selected.get(0).effective();
            String aspectRatio = text(item.spec().get("aspectRatio"));
            GenerationCreation creation = tasks.createFromAgentIntentWithReuse(
                    taskScope(session), item.modelId(), item.prompt(), aspectRatio, intentBase);
            Map<String, Object> extras = new LinkedHashMap<>();
            extras.put("taskId", creation.task().taskId());
            Map<String, Object> taskResult = null;
            if (creation.reused()) {
                taskResult = GenerationTaskViews.agentResult(creation.task());
                extras.put("taskResult", taskResult);
            }
            return new Outcome(true, null, List.of(creation.task().taskId()), creation.task().taskId(),
                    taskResult, null, null, extras);
        }
        return createBatch(session, waitId, merged, selected, selectedBatch, check, intentBase);
    }

    private Outcome createBatch(AgentSessionEntity session, String waitId, List<MergedItem> merged,
                                List<MergedItem> selected, GenerationBatchRequest.Parsed selectedBatch,
                                GenerationBatchPreflight.Check check, String intentBase) {
        Instant now = Instant.now();
        String batchId = "batch_" + UUID.randomUUID().toString().replace("-", "");
        GenerationBatchEntity batch = new GenerationBatchEntity();
        batch.setBatchId(batchId);
        batch.setProjectId(projectId(session));
        batch.setWorkspaceId(session.getWorkspaceId() == null ? "workspace_agent" : session.getWorkspaceId());
        batch.setSessionId(session.getId());
        batch.setOwnerUserId(session.getUserId());
        batch.setApprovalWaitId(waitId);
        batch.setStatus("queued");
        batch.setItemCount(merged.size());
        batch.setSelectedCount(selected.size());
        batch.setTotalCredits(check.totalCredits());
        batch.setCreatedAt(now);
        batch.setUpdatedAt(now);
        if (batches.insertBatch(batch) == 0) {
            GenerationBatchEntity committed = batches.findByApprovalWaitId(waitId);
            if (committed != null) {
                return replay(committed);
            }
            throw new ApiProblem(HttpStatus.CONFLICT, "GENERATION_BATCH_CONFLICT",
                    "generation batch already exists for this wait", false);
        }

        Map<Integer, TaskCreation> created = new LinkedHashMap<>();
        List<String> taskIds = new ArrayList<>();
        List<String> toEnqueue = new ArrayList<>();
        for (MergedItem item : selected) {
            GenerationBatchRequest.Item effective = item.effective();
            String itemKey = merged.size() == 1 ? intentBase : intentBase + ":i" + effective.index();
            GenerationCreation creation = tasks.createFromAgentIntentForBatch(
                    taskScope(session), effective.modelId(), effective.prompt(), effective.spec(),
                    preflight.referencesFor(session.getUserId(), projectId(session), effective),
                    itemKey, false);
            created.put(effective.index(), new TaskCreation(creation, effective, item));
            taskIds.add(creation.task().taskId());
            if (!creation.reused()) {
                toEnqueue.add(creation.task().taskId());
            }
        }

        for (MergedItem item : merged) {
            GenerationBatchRequest.Item effective = item.effective();
            TaskCreation task = created.get(effective.index());
            GenerationBatchItemEntity row = new GenerationBatchItemEntity();
            row.setBatchId(batchId);
            row.setItemIndex(effective.index());
            row.setOriginalRequestJson(writeJson(item.original()));
            row.setEffectiveRequestJson(writeJson(effective));
            row.setOverridesJson(item.overrides().isEmpty() ? null : writeJson(item.overrides()));
            row.setSelected(item.selected());
            row.setStatus(task == null ? "not_selected" : "queued");
            row.setCurrentTaskId(task == null ? null : task.creation().task().taskId());
            row.setCreatedAt(now);
            row.setUpdatedAt(now);
            batches.insertItem(row);
        }

        List<Map<String, Object>> overrides = merged.stream()
                .filter(item -> !item.overrides().isEmpty())
                .flatMap(item -> item.overrides().stream())
                .toList();
        List<Map<String, Object>> approved = selected.stream().map(item -> itemMap(item.effective(), true)).toList();
        String effectiveArgumentsJson = writeJson(Map.of("items", approved));
        String overridesJson = overrides.isEmpty() ? null : writeJson(overrides);
        afterCommit(toEnqueue);

        Map<String, Object> extras = new LinkedHashMap<>();
        extras.put("batchId", batchId);
        extras.put("taskIds", List.copyOf(taskIds));
        extras.put("approvedIndexes", selected.stream().map(item -> item.effective().index()).toList());
        if (!overrides.isEmpty()) {
            extras.put("userOverrides", overrides);
        }
        Map<String, Object> taskResult = null;
        if (selected.size() == 1) {
            TaskCreation only = created.get(selected.get(0).effective().index());
            if (only != null && only.creation().reused()) {
                taskResult = GenerationTaskViews.agentResult(only.creation().task());
                extras.put("taskResult", taskResult);
            }
            extras.put("taskId", taskIds.get(0));
        }
        return new Outcome(true, batchId, List.copyOf(taskIds), taskIds.isEmpty() ? null : taskIds.get(0),
                taskResult, effectiveArgumentsJson, overridesJson, extras);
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

    private Outcome replay(GenerationBatchEntity batch) {
        List<GenerationBatchItemEntity> items = batches.listItems(batch.getBatchId());
        List<String> taskIds = items.stream().filter(item -> item.getCurrentTaskId() != null)
                .map(GenerationBatchItemEntity::getCurrentTaskId).toList();
        Map<String, Object> extras = new LinkedHashMap<>();
        extras.put("batchId", batch.getBatchId());
        extras.put("taskIds", taskIds);
        if (!taskIds.isEmpty()) {
            extras.put("taskId", taskIds.get(0));
        }
        return new Outcome(true, batch.getBatchId(), taskIds, taskIds.isEmpty() ? null : taskIds.get(0),
                null, null, null, extras);
    }

    private List<MergedItem> merge(GenerationBatchRequest.Parsed parsed, List<ApprovalItemRequestDTO> edits) {
        Map<Integer, ApprovalItemRequestDTO> byIndex = new HashMap<>();
        if (edits != null) {
            for (ApprovalItemRequestDTO edit : edits) {
                if (edit == null || edit.index() == null) {
                    throw new ApiProblem(HttpStatus.BAD_REQUEST, "APPROVAL_ITEM_INVALID",
                            "each approval item needs an index", false);
                }
                if (byIndex.put(edit.index(), edit) != null) {
                    throw new ApiProblem(HttpStatus.BAD_REQUEST, "APPROVAL_ITEM_INVALID",
                            "duplicate approval item index: " + edit.index(), false);
                }
            }
        }
        List<MergedItem> merged = new ArrayList<>();
        for (GenerationBatchRequest.Item original : parsed.items()) {
            ApprovalItemRequestDTO edit = byIndex.remove(original.index());
            boolean selected = edit == null || !Boolean.FALSE.equals(edit.selected());
            Map<String, Object> spec = new LinkedHashMap<>(original.spec());
            if (edit != null && edit.spec() != null) {
                edit.spec().forEach((key, value) -> {
                    if (key != null && value != null) {
                        spec.put(key, value);
                    }
                });
            }
            Integer count = integer(spec.get("count"));
            if (count != null) {
                spec.put("count", count);
            }
            String modelId = edit != null && edit.modelId() != null && !edit.modelId().isBlank()
                    ? edit.modelId().strip() : original.modelId();
            GenerationBatchRequest.Item effective = new GenerationBatchRequest.Item(
                    original.index(), original.modality(), modelId, original.prompt(), Map.copyOf(spec),
                    count == null ? original.count() : count,
                    original.referenceAssetIds(), original.episodeIndex());
            merged.add(new MergedItem(original, effective, selected, diff(original, effective)));
        }
        if (!byIndex.isEmpty()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "APPROVAL_ITEM_INVALID",
                    "approval item index does not exist in this generation batch: "
                            + byIndex.keySet().iterator().next(), false);
        }
        return merged;
    }

    private static List<Map<String, Object>> diff(GenerationBatchRequest.Item original,
                                                  GenerationBatchRequest.Item effective) {
        List<Map<String, Object>> diff = new ArrayList<>();
        if (!same(original.modelId(), effective.modelId())) {
            diff.add(change(original.index(), "modelId",
                    Map.of("modelId", original.modelId()), Map.of("modelId", effective.modelId())));
        }
        for (String field : effective.spec().keySet()) {
            Object from = original.spec().get(field);
            Object to = effective.spec().get(field);
            if (!same(from, to)) {
                Map<String, Object> fromMap = new LinkedHashMap<>();
                fromMap.put(field, from);
                Map<String, Object> toMap = new LinkedHashMap<>();
                toMap.put(field, to);
                diff.add(change(original.index(), field, fromMap, toMap));
            }
        }
        return List.copyOf(diff);
    }

    private static Map<String, Object> change(int index, String field, Object from, Object to) {
        Map<String, Object> change = new LinkedHashMap<>();
        change.put("index", index);
        change.put("fields", List.of(field));
        change.put("from", from);
        change.put("to", to);
        return change;
    }

    private static boolean same(Object left, Object right) {
        return left == null ? right == null : String.valueOf(left).equals(String.valueOf(right));
    }

    private static Map<String, Object> itemMap(GenerationBatchRequest.Item item, boolean selected) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("index", item.index());
        map.put("selected", selected);
        map.put("modality", item.modality());
        map.put("modelId", item.modelId());
        map.put("prompt", item.prompt());
        map.put("spec", item.spec());
        map.put("referenceAssetIds", item.referenceAssetIds());
        if (item.episodeIndex() != null) {
            map.put("episodeIndex", item.episodeIndex());
        }
        return map;
    }

    private static GenerationBatchRequest.Parsed selected(List<MergedItem> merged) {
        List<GenerationBatchRequest.Item> items = merged.stream().filter(MergedItem::selected)
                .map(MergedItem::effective).toList();
        return new GenerationBatchRequest.Parsed(items, false, List.of());
    }

    private static GenerationBatchRequest.Parsed one(GenerationBatchRequest.Item item) {
        return new GenerationBatchRequest.Parsed(List.of(item), false, List.of());
    }

    private static void requireStructure(GenerationBatchRequest.Parsed parsed) {
        if (!parsed.structuralErrors().isEmpty()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "GENERATION_BATCH_INVALID",
                    String.join("; ", parsed.structuralErrors()), false);
        }
    }

    private static ApiProblem preflightProblem(List<String> errors) {
        return new ApiProblem(HttpStatus.UNPROCESSABLE_ENTITY, "GENERATION_PREFLIGHT_FAILED",
                String.join("; ", errors), false);
    }

    /** generation_task.project_id 沿用 master 单条路径的 workspaceId（画布与幂等复用按它找任务）；资产引用仍按项目 id。 */
    private static String taskScope(AgentSessionEntity session) {
        return session.getWorkspaceId();
    }

    private static String projectId(AgentSessionEntity session) {
        return session.getProjectId() == null || session.getProjectId().isBlank()
                ? "project_agent" : session.getProjectId();
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static Integer integer(Object value) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        if (value instanceof String text && !text.isBlank()) {
            try {
                return Integer.parseInt(text.strip());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception exception) {
            throw new IllegalStateException("cannot serialize generation batch payload", exception);
        }
    }

    private record MergedItem(GenerationBatchRequest.Item original,
                              GenerationBatchRequest.Item effective,
                              boolean selected,
                              List<Map<String, Object>> overrides) {
    }

    private record TaskCreation(GenerationCreation creation, GenerationBatchRequest.Item effective,
                                MergedItem merged) {
    }

    public record Outcome(boolean approved,
                          String batchId,
                          List<String> taskIds,
                          String firstTaskId,
                          Map<String, Object> taskResult,
                          String effectiveArgumentsJson,
                          String overridesJson,
                          Map<String, Object> deliveryExtras) {
    }
}
