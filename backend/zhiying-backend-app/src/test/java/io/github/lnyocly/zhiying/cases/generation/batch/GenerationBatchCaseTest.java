package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalItemRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalQuoteRequestDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationBilling;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationTerminalEffects;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationBatchRepository;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GenerationBatchCaseTest {

    private static final String USER = "u_1";
    private static final String PROJECT = "prj_1";

    private final FakeBatches batches = new FakeBatches();
    private final RecordingLedger ledger = new RecordingLedger();
    private final RecordingAccounts accounts = new RecordingAccounts(100);
    private final List<String> enqueued = new ArrayList<>();
    private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
    private final Catalog catalog = new Catalog();
    private final InMemoryGenerationTaskRepository taskRepo = new InMemoryGenerationTaskRepository();
    private final GenerationBatchCase batchCase = batchCase();

    @Test
    void twoItemApprovalCreatesOneBatchTwoTasksAndOneFreezeEach() {
        Map<String, Object> arguments = Map.of("items", List.of(
                item(0, 1), item(1, 2)));

        GenerationBatchCase.Outcome outcome = batchCase.execute(session(), "w_1", arguments,
                new ApprovalDecisionRequestDTO("approve", null, null, null, null, null), "ses_1:w_1");

        assertTrue(outcome.approved());
        assertEquals(2, outcome.taskIds().size());
        assertEquals(1, batches.byWait.size());
        assertEquals(2, batches.byWait.get("w_1").items.size());
        assertEquals(2, enqueued.size());
        for (String taskId : outcome.taskIds()) {
            assertEquals(1, ledger.countByRef("gen_freeze", taskId), "one freeze per task: " + taskId);
            // 与 master 单条路径同口径：任务按 workspaceId 落库（画布与幂等复用按它找）。
            assertEquals("ws_1", taskRepo.findById(taskId).orElseThrow().projectId());
        }
    }

    @Test
    void repeatedApprovalForTheSameWaitReplaysTheCommittedBatch() {
        Map<String, Object> arguments = Map.of("items", List.of(item(0, 1), item(1, 1)));
        GenerationBatchCase.Outcome first = batchCase.execute(session(), "w_1", arguments,
                new ApprovalDecisionRequestDTO("approve", null, null, null, null, null), "ses_1:w_1");
        GenerationBatchCase.Outcome replay = batchCase.execute(session(), "w_1", arguments,
                new ApprovalDecisionRequestDTO("approve", null, null, null, null, null), "ses_1:w_1");

        assertEquals(first.batchId(), replay.batchId());
        assertEquals(first.taskIds(), replay.taskIds());
        assertEquals(2, replay.taskIds().size());
        assertEquals(2, enqueued.size(), "replay never enqueues again");
    }

    @Test
    void deselectingAnItemOnlyCreatesTheSelectedTaskAndKeepsItInAudit() {
        Map<String, Object> arguments = Map.of("items", List.of(item(0, 1), item(1, 1)));
        ApprovalDecisionRequestDTO request = new ApprovalDecisionRequestDTO("approve", null, null,
                null, null, null, null, List.of(new ApprovalItemRequestDTO(1, false, null, null)));

        GenerationBatchCase.Outcome outcome = batchCase.execute(session(), "w_1", arguments, request, "ses_1:w_1");

        assertEquals(1, outcome.taskIds().size());
        assertEquals(2, batches.byWait.get("w_1").items.size());
        GenerationBatchItemEntity second = batches.byWait.get("w_1").items.get(1);
        assertEquals("not_selected", second.getStatus());
        assertEquals(false, second.isSelected());
        assertTrue(outcome.effectiveArgumentsJson().contains("\"index\":0"));
        assertFalse(outcome.effectiveArgumentsJson().contains("\"index\":1"));
    }

    @Test
    void modelOverrideIsRecordedAsACompactDiffAndUsedForTheTask() {
        Map<String, Object> arguments = Map.of("items", List.of(item(0, 1)));
        ApprovalDecisionRequestDTO request = new ApprovalDecisionRequestDTO("approve", null, null,
                null, null, null, null, List.of(new ApprovalItemRequestDTO(0, true, "video-b",
                        Map.of("count", 2))));

        GenerationBatchCase.Outcome outcome = batchCase.execute(session(), "w_1", arguments, request, "ses_1:w_1");

        assertEquals(1, outcome.taskIds().size());
        assertNotNull(outcome.overridesJson());
        assertTrue(outcome.overridesJson().contains("video-b"), outcome.overridesJson());
        assertTrue(outcome.overridesJson().contains("\"count\""), outcome.overridesJson());
        assertTrue(outcome.effectiveArgumentsJson().contains("video-b"), outcome.effectiveArgumentsJson());
    }

    @Test
    void emptySelectionIsEquivalentToRejectAndCreatesNoBatch() {
        Map<String, Object> arguments = Map.of("items", List.of(item(0, 1)));
        ApprovalDecisionRequestDTO request = new ApprovalDecisionRequestDTO("approve", null, null,
                null, null, null, null, List.of(new ApprovalItemRequestDTO(0, false, null, null)));

        GenerationBatchCase.Outcome outcome = batchCase.execute(session(), "w_1", arguments, request, "ses_1:w_1");

        assertFalse(outcome.approved());
        assertTrue(batches.byWait.isEmpty());
        assertTrue(enqueued.isEmpty());
    }

    @Test
    void quoteReportsPerItemAndTotalCreditsWithFiveMinuteTtl() {
        Map<String, Object> quote = batchCase.quote(session(), "w_1",
                Map.of("items", List.of(item(0, 1), item(1, 2))), new ApprovalQuoteRequestDTO(null));

        assertEquals(Boolean.TRUE, quote.get("ok"));
        assertEquals(2, ((List<?>) quote.get("items")).size());
        assertEquals(2, quote.get("totalCredits"));
        assertTrue(String.valueOf(quote.get("quoteId")).startsWith("quote_"));
        assertNotNull(quote.get("expiresAt"));
    }

    @Test
    void quoteAvoidsNPlusOnePreflightAndBalanceLookupsForMultiItemBatch() {
        ApprovalQuoteRequestDTO request = new ApprovalQuoteRequestDTO(List.of(
                new ApprovalItemRequestDTO(3, false, null, null)));
        Map<String, Object> quote = batchCase.quote(session(), "w_nplus1",
                Map.of("items", List.of(item(0, 1), item(1, 1), item(2, 1), item(3, 1))), request);

        assertEquals(4, ((List<?>) quote.get("items")).size());
        assertEquals(3, quote.get("totalCredits"), "only 3 selected items count toward total");
        assertEquals(1, accounts.findByIdCalls, "balance must be queried once per quote, not N+1 times");
        assertEquals(2, catalog.findByIdCalls,
                "same model across 4 items must query catalog once in preflight + once in billing");
    }

    private GenerationBatchCase batchCase() {
        GenerationBilling billing = new GenerationBilling(
                new CreditCaseImpl(accounts, ledger), ledger, catalog, new NoCredentials());
        GenerationBatchPreflight preflight = new GenerationBatchPreflight(mapper, catalog,
                new NoCredentials(), new NoAssets(), new NoAssetContent(), billing,
                new CreditCaseImpl(accounts, ledger));
        GenerationTaskCaseImpl tasks = new GenerationTaskCaseImpl(
                taskRepo, mapper, allOnFlags(), quietAudit(), catalog,
                () -> USER, queue(), bus(), new NoAssetContent(), billing,
                new GenerationTerminalEffects(null, null, mapper));
        return new GenerationBatchCase(tasks, batches, preflight, queue(), mapper);
    }

    private GenerationJobQueue queue() {
        return new GenerationJobQueue() {
            public void enqueue(String taskId) { enqueued.add(taskId); }
            public String take(java.time.Duration timeout) { return null; }
            public boolean claim(String taskId, java.time.Duration ttl) { return true; }
        };
    }

    private static GenerationEventBus bus() {
        return new GenerationEventBus() {
            public void publish(String taskId, String snapshotJson) { }
            public AutoCloseable subscribe(String taskId, java.util.function.Consumer<String> listener) {
                return () -> { };
            }
        };
    }

    private static io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl allOnFlags() {
        io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository repo =
                new io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository() {
                    public Boolean findOverride(String key) { return true; }
                    public io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity findByKey(String key) { return null; }
                    public List<io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity> listAll() { return List.of(); }
                    public void upsert(String key, boolean enabled, String updatedBy, Instant now) { }
                };
        return new io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl(repo, true, true, true, true);
    }

    private static io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl quietAudit() {
        io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository repo =
                new io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository() {
                    public void insert(io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity log) { }
                    public List<io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity> list(
                            String q, String actionPrefix, Instant from, Instant to, int limit, int offset) {
                        return List.of();
                    }
                    public long count(String q, String actionPrefix, Instant from, Instant to) { return 0; }
                };
        return new io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl(repo, new ObjectMapper(),
                new io.micrometer.core.instrument.simple.SimpleMeterRegistry(), () -> null);
    }

    private static AgentSessionEntity session() {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId("ses_1");
        session.setUserId(USER);
        session.setWorkspaceId("ws_1");
        session.setProjectId(PROJECT);
        return session;
    }

    private static Map<String, Object> item(int index, int count) {
        return Map.of(
                "modality", "video",
                "modelId", "video-a",
                "prompt", "镜头 " + index,
                "spec", Map.of("aspectRatio", "9:16", "count", count));
    }

    private static final class Catalog implements ModelCatalogRepository {
        private static final String VIDEO = """
                {"parameterSchema":{"aspectRatio":{"enum":["9:16","16:9"]},
                "resolution":{"enum":["720p","1080p"]},
                "quality":{"enum":["standard","high"]},
                "count":{"type":"integer","min":1,"max":4}}}
                """;

        public List<Map<String, Object>> listEnabled(String modality) {
            return "video".equals(modality) ? List.of(row("video-a"), row("video-b")) : List.of();
        }

        int findByIdCalls;

        public Map<String, Object> findById(String id) {
            findByIdCalls++;
            return "video-a".equals(id) || "video-b".equals(id) ? row(id) : null;
        }

        private static Map<String, Object> row(String id) {
            return Map.of("id", id, "modality", "video", "enabled", true,
                    "creditCost", 1, "metadataJson", VIDEO);
        }
    }

    private static final class NoCredentials implements UserProviderCredentialRepository {
        public List<io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential> listByOwner(String owner) { return List.of(); }
        public java.util.Optional<io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential> find(
                String owner, String platform) { return java.util.Optional.empty(); }
        public List<io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential> listEnabledByOwner(String owner) { return List.of(); }
        public io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential save(
                io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential credential) { return credential; }
        public boolean delete(String owner, String platform) { return false; }
    }

    private static final class NoAssets implements io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository {
        public List<io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity> listByProject(
                String projectId, String ownerUserId) { return List.of(); }
        public io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity findOwned(
                String projectId, String assetId, String ownerUserId) { return null; }
        public int insert(io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity asset) { return 0; }
        public int updateOwned(io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity asset) { return 0; }
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                   Instant deletedAt, Instant updatedAt) { return 0; }
    }

    private static final class NoAssetContent implements io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader {
        public io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService.StoredContent read(
                String projectId, String assetId) { throw new UnsupportedOperationException(); }
    }

    private static final class FakeBatches implements GenerationBatchRepository {
        final Map<String, Batch> byWait = new LinkedHashMap<>();

        public int insertBatch(GenerationBatchEntity batch) {
            if (byWait.containsKey(batch.getApprovalWaitId())) return 0;
            Batch saved = new Batch(batch.getBatchId());
            saved.entity = batch;
            byWait.put(batch.getApprovalWaitId(), saved);
            return 1;
        }

        public GenerationBatchEntity findByApprovalWaitId(String approvalWaitId) {
            Batch batch = byWait.get(approvalWaitId);
            return batch == null ? null : batch.entity;
        }

        public int insertItem(GenerationBatchItemEntity item) {
            byWait.values().stream().filter(b -> b.entity.getBatchId().equals(item.getBatchId()))
                    .findFirst().orElseThrow().items.add(item);
            return 1;
        }

        public List<GenerationBatchItemEntity> listItems(String batchId) {
            return byWait.values().stream().filter(b -> b.entity.getBatchId().equals(batchId))
                    .findFirst().map(b -> List.copyOf(b.items)).orElse(List.of());
        }

        public GenerationBatchEntity findById(String batchId) {
            return batch(batchId) == null ? null : batch(batchId).entity;
        }

        public GenerationBatchEntity findLatestBySession(String sessionId, String ownerUserId) {
            GenerationBatchEntity latest = null;
            for (Batch entry : byWait.values()) {
                if (java.util.Objects.equals(sessionId, entry.entity.getSessionId())
                        && java.util.Objects.equals(ownerUserId, entry.entity.getOwnerUserId())) {
                    latest = entry.entity;
                }
            }
            return latest;
        }

        public GenerationBatchEntity lockById(String batchId) {
            return findById(batchId);
        }

        public GenerationBatchItemEntity findItemByTaskId(String taskId) {
            return byWait.values().stream().flatMap(b -> b.items.stream())
                    .filter(item -> taskId != null && taskId.equals(item.getCurrentTaskId()))
                    .findFirst().orElse(null);
        }

        public int closeBatch(String batchId, String status, Instant updatedAt) {
            Batch batch = batch(batchId);
            if (batch == null || !List.of("queued", "running").contains(batch.entity.getStatus())) {
                return 0;
            }
            batch.entity.setStatus(status);
            batch.entity.setUpdatedAt(updatedAt);
            return 1;
        }

        public int updateItemStatus(String batchId, int itemIndex, String status, String errorJson,
                                    Instant updatedAt) {
            GenerationBatchItemEntity item = item(batchId, itemIndex);
            if (item == null) return 0;
            item.setStatus(status);
            item.setErrorJson(errorJson);
            item.setUpdatedAt(updatedAt);
            return 1;
        }

        public int updateItemRetry(String batchId, int itemIndex, String taskId, String status,
                                   Instant updatedAt) {
            GenerationBatchItemEntity item = item(batchId, itemIndex);
            if (item == null) return 0;
            item.setCurrentTaskId(taskId);
            item.setStatus(status);
            item.setReused(false);
            item.setUpdatedAt(updatedAt);
            return 1;
        }

        public int updateItemTask(String batchId, int itemIndex, String taskId, String effectiveRequestJson,
                                  String overridesJson, String status, Instant updatedAt) {
            return 1;
        }

        public List<GenerationBatchEntity> listOpen(int limit) {
            return byWait.values().stream().map(b -> b.entity)
                    .filter(b -> List.of("queued", "running").contains(b.getStatus()))
                    .limit(limit).toList();
        }

        private Batch batch(String batchId) {
            return byWait.values().stream()
                    .filter(b -> b.entity.getBatchId().equals(batchId)).findFirst().orElse(null);
        }

        private GenerationBatchItemEntity item(String batchId, int itemIndex) {
            Batch batch = batch(batchId);
            return batch == null ? null : batch.items.stream()
                    .filter(item -> item.getItemIndex() == itemIndex).findFirst().orElse(null);
        }
    }

    private static final class Batch {
        final String batchId;
        GenerationBatchEntity entity;
        final List<GenerationBatchItemEntity> items = new ArrayList<>();
        Batch(String batchId) { this.batchId = batchId; }
    }

    private static final class RecordingAccounts
            implements io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository {
        int balance;
        int frozen;
        int findByIdCalls;
        RecordingAccounts(int balance) { this.balance = balance; }
        public io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity findById(String userId) {
            findByIdCalls++;
            var account = new io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity();
            account.setUserId(userId);
            account.setBalance(balance);
            account.setFrozen(frozen);
            return account;
        }
        public int upsert(String userId, int value, int held, Instant now) { balance = value; frozen = held; return 1; }
        public int freeze(String userId, int amount, Instant now) {
            if (balance < amount) return 0;
            balance -= amount;
            frozen += amount;
            return 1;
        }
        public int settle(String userId, int amount, Instant now) { frozen -= amount; return 1; }
        public int refund(String userId, int amount, Instant now) { frozen -= amount; balance += amount; return 1; }
        public int deduct(String userId, int amount, Instant now) { if (balance < amount) return 0; balance -= amount; return 1; }
        public int grant(String userId, int amount, Instant now) { balance += amount; return 1; }
        public List<io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity> listAll() {
            return List.of(findById(USER));
        }
    }

    private static final class RecordingLedger
            implements io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository {
        final List<io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity> entries = new ArrayList<>();
        public int insert(io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity entry) {
            entries.add(entry);
            return 1;
        }
        public List<io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity> listByUser(
                String userId, int limit) { return List.of(); }
        public int countByRef(String refType, String refId) {
            return (int) entries.stream().filter(e -> refType.equals(e.getRefType())
                    && refId.equals(e.getRefId())).count();
        }
        public io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity findByRef(
                String type, String refType, String refId) {
            return entries.stream().filter(e -> type.equals(e.getType())
                    && refType.equals(e.getRefType()) && refId.equals(e.getRefId())).findFirst().orElse(null);
        }
    }
}
