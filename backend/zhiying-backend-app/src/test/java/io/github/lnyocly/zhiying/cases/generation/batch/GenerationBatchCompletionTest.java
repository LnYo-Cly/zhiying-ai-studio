package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationBatchRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Y7-PR2 rollup contract: every terminal item funnels through the batch lock, and
 * only the caller that observes all current tasks terminal delivers one summary.
 */
class GenerationBatchCompletionTest {

    private static final String BATCH = "batch_1";

    private final FakeBatches batches = new FakeBatches();
    private final InMemoryGenerationTaskRepository tasks = new InMemoryGenerationTaskRepository();
    private final List<Map<String, Object>> delivered = new CopyOnWriteArrayList<>();
    private final AtomicInteger deliveries = new AtomicInteger();
    /** false = 续跑回合还没 park 出 async wait，投递落空。 */
    private volatile boolean waitParked = true;
    private final IStudioAgentCase agentCase = agentCase();
    private final GenerationBatchCompletion completion = new GenerationBatchCompletion(
            batches, tasks, new GenerationBatchSummary(new ObjectMapper(), null),
            new ObjectMapper(), agentCase, null);

    @Test
    void onlyTheLastTerminalItemDeliversTheSummary() {
        seed(2);
        GenerationTask first = task("gen_a", GenerationTaskStatus.SUCCEEDED, null);
        tasks.save(first);
        tasks.save(task("gen_b", GenerationTaskStatus.RUNNING, null));

        assertTrue(completion.onItemTerminal(first));
        assertEquals(0, deliveries.get(), "one item still runs: no wake yet");

        GenerationTask second = task("gen_b", GenerationTaskStatus.FAILED,
                new GenerationError("generation_provider_error", "boom", false, null, null));
        tasks.save(second);
        assertTrue(completion.onItemTerminal(second));
        assertEquals(1, deliveries.get(), "the last terminal item wakes the agent exactly once");
        Map<String, Object> summary = delivered.get(0);
        assertEquals("partial", summary.get("status"));
        assertEquals(2, ((List<?>) summary.get("items")).size());
        Map<?, ?> counts = (Map<?, ?>) summary.get("summary");
        assertEquals(2, counts.get("requested"));
        assertEquals(2, counts.get("approved"));
        assertEquals(1, counts.get("succeeded"));
        assertEquals(1, counts.get("failed"));
    }

    @Test
    void duplicateTerminalNeverDeliversTwice() {
        seed(2);
        GenerationTask first = task("gen_a", GenerationTaskStatus.SUCCEEDED, null);
        GenerationTask second = task("gen_b", GenerationTaskStatus.SUCCEEDED, null);
        tasks.save(first);
        tasks.save(second);

        completion.onItemTerminal(first);
        completion.onItemTerminal(second);
        completion.onItemTerminal(second);
        completion.onItemTerminal(first);

        assertEquals(1, deliveries.get());
    }

    // 并发两项同时终态只投递一次：由 PG 批行锁（select … for update）保证，
    // 真实并发见 GenerationBatchExecutionDbTest（两个独立连接 + CyclicBarrier）；内存替身没有行锁，不在此重复。

    @Test
    void staleSweepClosesAnAlreadyTerminalBatchOnce() {
        seed(2);
        tasks.save(task("gen_a", GenerationTaskStatus.SUCCEEDED, null));
        tasks.save(task("gen_b", GenerationTaskStatus.CANCELLED, null));

        assertEquals(1, completion.sweepStale(10));
        assertEquals(0, completion.sweepStale(10), "a closed batch is not rolled up again");
        assertEquals(1, deliveries.get());
        assertEquals("partial", delivered.get(0).get("status"));
    }

    /** 任务在 wait park 之前就全终态：投递落空时批保持打开，rescan 在 wait 出现后补投且只投一次。 */
    @Test
    void terminalBeforeTheWaitParksKeepsTheBatchOpenUntilDelivered() {
        seed(1);
        waitParked = false;
        GenerationTask done = task("gen_a", GenerationTaskStatus.FAILED,
                new GenerationError("generation_provider_error", "fast fail", false, null, null));
        tasks.save(done);

        assertTrue(completion.onItemTerminal(done));
        assertEquals(0, deliveries.get());
        assertEquals(0, completion.sweepStale(10), "still no wait: stay open");

        waitParked = true;
        assertEquals(1, completion.sweepStale(10));
        assertEquals(0, completion.sweepStale(10));
        assertEquals(1, deliveries.get());
    }

    /** §3.6 item contract: overrides as from/to, reuse flag, and asset ids from the produced object. */
    @Test
    void summaryCarriesOverridesReusedFlagAndAssetIds() {
        seedWithOverrides();
        String uri = "storage://object/sha-a";
        tasks.save(new GenerationTask("gen_a", "ws_1", "shot_1", "video-b", 1, "agent_gen_a", "fp", null,
                "{}", "u_1", GenerationTaskStatus.SUCCEEDED, null,
                List.of(new io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate(
                        "c0", GenerationTaskStatus.SUCCEEDED, uri, null, null, 1000L, "video-b",
                        Map.of(), "sha-a")), null, Instant.now(), Instant.now(), Instant.now(), 0, null));
        GenerationBatchCompletion withAssets = new GenerationBatchCompletion(
                batches, tasks, new GenerationBatchSummary(new ObjectMapper(), assets()),
                new ObjectMapper(), agentCase, null);

        withAssets.onItemTerminal(tasks.findById("gen_a").orElseThrow());

        Map<String, Object> summary = delivered.get(0);
        Map<?, ?> item = (Map<?, ?>) ((List<?>) summary.get("items")).get(0);
        assertEquals(true, item.get("reused"));
        assertEquals(List.of("ast_1"), item.get("assetIds"));
        Map<?, ?> overrides = (Map<?, ?>) item.get("overrides");
        Map<?, ?> modelId = (Map<?, ?>) overrides.get("modelId");
        assertEquals("video-a", modelId.get("from"));
        assertEquals("video-b", modelId.get("to"));
    }

    @Test
    void terminalTaskOutsideABatchIsNotConsumed() {
        assertEquals(false, completion.onItemTerminal(task("gen_other", GenerationTaskStatus.SUCCEEDED, null)));
        assertEquals(0, deliveries.get());
    }

    private void seed(int count) {
        GenerationBatchEntity batch = new GenerationBatchEntity();
        batch.setBatchId(BATCH);
        batch.setProjectId("prj_1");
        batch.setOwnerUserId("u_1");
        batch.setWorkspaceId("ws_1");
        batch.setSessionId("ses_1");
        batch.setApprovalWaitId("w_1");
        batch.setStatus("queued");
        batch.setItemCount(count);
        batch.setSelectedCount(count);
        batch.setCreatedAt(Instant.now());
        batch.setUpdatedAt(Instant.now());
        batches.insertBatch(batch);
        for (int index = 0; index < count; index++) {
            GenerationBatchItemEntity item = new GenerationBatchItemEntity();
            item.setBatchId(BATCH);
            item.setItemIndex(index);
            item.setSelected(true);
            item.setStatus("queued");
            item.setCurrentTaskId(index == 0 ? "gen_a" : "gen_b");
            item.setOriginalRequestJson("{}");
            item.setEffectiveRequestJson("{}");
            item.setCreatedAt(Instant.now());
            item.setUpdatedAt(Instant.now());
            batches.insertItem(item);
        }
    }

    private void seedWithOverrides() {
        GenerationBatchEntity batch = new GenerationBatchEntity();
        batch.setBatchId(BATCH);
        batch.setProjectId("prj_1");
        batch.setOwnerUserId("u_1");
        batch.setWorkspaceId("ws_1");
        batch.setSessionId("ses_1");
        batch.setApprovalWaitId("w_1");
        batch.setStatus("queued");
        batch.setItemCount(1);
        batch.setSelectedCount(1);
        batch.setCreatedAt(Instant.now());
        batch.setUpdatedAt(Instant.now());
        batches.insertBatch(batch);
        GenerationBatchItemEntity item = new GenerationBatchItemEntity();
        item.setBatchId(BATCH);
        item.setItemIndex(0);
        item.setSelected(true);
        item.setReused(true);
        item.setStatus("queued");
        item.setCurrentTaskId("gen_a");
        item.setOriginalRequestJson("{}");
        item.setEffectiveRequestJson("{\"modelId\":\"video-b\"}");
        item.setOverridesJson("[{\"index\":0,\"fields\":[\"modelId\"],"
                + "\"from\":{\"modelId\":\"video-a\"},\"to\":{\"modelId\":\"video-b\"}}]");
        item.setCreatedAt(Instant.now());
        item.setUpdatedAt(Instant.now());
        batches.insertItem(item);
    }

    private static io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository assets() {
        return new io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository() {
            public List<io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity> listByProject(
                    String projectId, String ownerUserId) {
                return List.of(new io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity(
                        "ast_1", "prj_1", "u_1", "video", "shot", "active", "[]", "{}",
                        "storage://object/sha-a", null, null, Instant.now(), Instant.now()));
            }

            public io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity findOwned(
                    String projectId, String assetId, String ownerUserId) {
                return null;
            }

            public int insert(io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity asset) {
                return 0;
            }

            public int updateOwned(io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity asset) {
                return 0;
            }

            public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                       Instant deletedAt, Instant updatedAt) {
                return 0;
            }
        };
    }

    private static GenerationTask task(String taskId, GenerationTaskStatus status, GenerationError error) {
        Instant now = Instant.now();
        return new GenerationTask(taskId, "ws_1", "shot_1", "video-a", 1, "agent_" + taskId,
                "fp", null, "{}", "u_1", status, null, List.of(), error, now, now,
                status.isTerminal() ? now : null, 0, null);
    }

    private IStudioAgentCase agentCase() {
        return (IStudioAgentCase) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { IStudioAgentCase.class },
                (proxy, method, args) -> {
                    if ("deliverAsyncOperationResult".equals(method.getName())) {
                        if (!waitParked) {
                            return false;
                        }
                        deliveries.incrementAndGet();
                        @SuppressWarnings("unchecked")
                        Map<String, Object> summary = (Map<String, Object>) args[1];
                        delivered.add(summary);
                        return true;
                    }
                    throw new UnsupportedOperationException(method.getName());
                });
    }

    private static final class FakeBatches implements GenerationBatchRepository {
        private final Map<String, GenerationBatchEntity> batches = new LinkedHashMap<>();
        private final Map<String, List<GenerationBatchItemEntity>> items = new LinkedHashMap<>();

        public synchronized int insertBatch(GenerationBatchEntity batch) {
            batches.put(batch.getBatchId(), batch);
            items.put(batch.getBatchId(), new ArrayList<>());
            return 1;
        }

        public synchronized GenerationBatchEntity findByApprovalWaitId(String approvalWaitId) {
            return batches.values().stream()
                    .filter(batch -> approvalWaitId.equals(batch.getApprovalWaitId()))
                    .findFirst().orElse(null);
        }

        public synchronized GenerationBatchEntity findById(String batchId) {
            return batches.get(batchId);
        }

        public synchronized GenerationBatchEntity findLatestBySession(String sessionId, String ownerUserId) {
            GenerationBatchEntity latest = null;
            for (GenerationBatchEntity entry : batches.values()) {
                if (java.util.Objects.equals(sessionId, entry.getSessionId())
                        && java.util.Objects.equals(ownerUserId, entry.getOwnerUserId())) {
                    latest = entry;
                }
            }
            return latest;
        }

        public synchronized GenerationBatchEntity lockById(String batchId) {
            return batches.get(batchId);
        }

        public synchronized int insertItem(GenerationBatchItemEntity item) {
            items.get(item.getBatchId()).add(item);
            return 1;
        }

        public synchronized List<GenerationBatchItemEntity> listItems(String batchId) {
            return List.copyOf(items.getOrDefault(batchId, List.of()));
        }

        public synchronized GenerationBatchItemEntity findItemByTaskId(String taskId) {
            return items.values().stream().flatMap(List::stream)
                    .filter(item -> taskId != null && taskId.equals(item.getCurrentTaskId()))
                    .findFirst().orElse(null);
        }

        public synchronized int closeBatch(String batchId, String status, Instant updatedAt) {
            GenerationBatchEntity batch = batches.get(batchId);
            if (batch == null || !List.of("queued", "running").contains(batch.getStatus())) {
                return 0;
            }
            batch.setStatus(status);
            batch.setUpdatedAt(updatedAt);
            return 1;
        }

        public synchronized int updateItemStatus(String batchId, int itemIndex, String status,
                                                 String errorJson, Instant updatedAt) {
            GenerationBatchItemEntity item = item(batchId, itemIndex);
            if (item == null) return 0;
            item.setStatus(status);
            item.setErrorJson(errorJson);
            item.setUpdatedAt(updatedAt);
            return 1;
        }

        public synchronized int updateItemRetry(String batchId, int itemIndex, String taskId,
                                                String status, Instant updatedAt) {
            return 0;
        }

        public synchronized int updateItemTask(String batchId, int itemIndex, String taskId,
                                               String effectiveRequestJson, String overridesJson,
                                               String status, Instant updatedAt) {
            return 0;
        }

        public synchronized List<GenerationBatchEntity> listOpen(int limit) {
            return batches.values().stream()
                    .filter(batch -> List.of("queued", "running").contains(batch.getStatus()))
                    .limit(limit).toList();
        }

        private GenerationBatchItemEntity item(String batchId, int itemIndex) {
            return items.getOrDefault(batchId, List.of()).stream()
                    .filter(item -> item.getItemIndex() == itemIndex).findFirst().orElse(null);
        }
    }
}
