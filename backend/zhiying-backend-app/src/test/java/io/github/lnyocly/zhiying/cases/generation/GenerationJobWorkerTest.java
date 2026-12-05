package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditReservationRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.function.BooleanSupplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * W4a worker 链路：create() 只入队，独立 worker 消费队列把任务推进到终态，
 * 每次落库广播 generation-task.v1 快照事件。claim 挡重复投递；rescan 兜底恢复。
 */
class GenerationJobWorkerTest {

    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private final InMemoryGenerationTaskRepository tasks = new InMemoryGenerationTaskRepository();
    private final FakeQueue queue = new FakeQueue();
    private final RecordingBus bus = new RecordingBus();
    private final FakeVideoAdapter videoAdapter = new FakeVideoAdapter();
    private final FakeStorage storage = new FakeStorage();
    private final RecordingFinalizer finalizer = new RecordingFinalizer();

    private GenerationTaskCaseImpl service;
    private GenerationTaskExecutor executor;
    private GenerationJobWorker worker;

    @BeforeEach
    void setUp() {
        GenerationBilling billing = new GenerationBilling(
                new CreditCaseImpl(new FakeAccounts(), new FakeLedger()), new FakeLedger(), catalog(), null);
        GenerationTerminalEffects effects = new GenerationTerminalEffects(finalizer, noAgentCase(), json);
        service = new GenerationTaskCaseImpl(tasks, json, featureFlags(), audit(), catalog(),
                () -> "user-1", queue, bus, noAssetContent(), billing, effects);
        executor = new GenerationTaskExecutor(tasks, videoAdapter, billing, effects,
                storage, null, json, bus, 5, 2, 10);
        // pollInterval=10ms/takeTimeout=1s 让测试毫秒级推进
        worker = new GenerationJobWorker(tasks, queue, executor, featureFlags(), noAgentCase(),
                new GenerationBillingReconciler(noFrozenReservations(), tasks, billing, 600_000L, 100),
                2, 10, 1, 10, 30);
        worker.start();
    }

    @AfterEach
    void tearDown() {
        worker.stop();
    }

    /** 无缓存替身：解析不出内容身份 → 这些用例只走非复用路径。 */
    private static AssetContentReader noAssetContent() {
        return new AssetContentReader() {
            @Override
            public StorageService.StoredContent read(String projectId, String assetId) {
                throw new UnsupportedOperationException();
            }
        };
    }

    /** 端到端：create 仅入队 → worker claim+提交+轮询到 succeeded + 终态事件广播。 */
    @Test
    void consumesQueuedJobToTerminalAndBroadcastsSnapshots() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_a", "推近"), null);
        assertEquals("queued", created.status());
        // case 层不持有适配器，结构上不可能执行——断言点是"作业已投递队列"
        assertTrue(queue.enqueued.contains(created.taskId()));

        // 终态快照在落库之后发布：等待可观察的事件本身——等行状态会在快照未达时提前放行。
        awaitTrue(() -> statusOf(lastEvent(created.taskId())).equals("succeeded"), 10_000);

        assertEquals(GenerationTaskStatus.SUCCEEDED,
                tasks.findById(created.taskId()).orElseThrow().status());
        assertEquals(1, videoAdapter.submitCalls);
        assertTrue(videoAdapter.ranOnVirtualThread, "generation worker should execute jobs on JDK 25 virtual threads");
        assertTrue(videoAdapter.pollCalls >= 1);
        List<String> events = bus.eventsFor(created.taskId());
        assertTrue(events.stream().anyMatch(payload -> statusOf(payload).equals("submitted")),
                "expected a submitted snapshot, got: " + events);
        assertEquals("succeeded", statusOf(events.get(events.size() - 1)));
    }

    /** 并发面：两条作业由池内两线程同时消费，互不阻塞到终态。 */
    @Test
    void consumesConcurrentJobs() throws Exception {
        GenerationTaskResponseDTO first = service.create(request("shot_c1", "甲"), null);
        GenerationTaskResponseDTO second = service.create(request("shot_c2", "乙"), null);

        awaitTrue(() -> tasks.findById(first.taskId()).orElseThrow().status().isTerminal()
                        && tasks.findById(second.taskId()).orElseThrow().status().isTerminal(),
                10_000);

        assertEquals(GenerationTaskStatus.SUCCEEDED, tasks.findById(first.taskId()).orElseThrow().status());
        assertEquals(GenerationTaskStatus.SUCCEEDED, tasks.findById(second.taskId()).orElseThrow().status());
    }

    /** 重复投递/重放安全：同一 taskId 只被一个 worker claim 执行一次 submit。 */
    @Test
    void claimDeduplicatesRedelivery() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_d", "环绕"), null);
        queue.enqueue(created.taskId()); // rescan/重复投递造成的第二条消息

        awaitTrue(() -> tasks.findById(created.taskId()).orElseThrow().status().isTerminal(), 10_000);
        // 第二条消息也被消费线程取走并尝试 claim，但被抢占挡下——不重复执行
        awaitTrue(() -> queue.claimAttempts.getOrDefault(created.taskId(), 0) >= 2, 10_000);

        assertEquals(1, videoAdapter.submitCalls);
        assertEquals(GenerationTaskStatus.SUCCEEDED,
                tasks.findById(created.taskId()).orElseThrow().status());
    }

    /** rescan 把 DB pending 行重投队列——模拟队列消息彻底丢失的恢复路径。 */
    @Test
    void rescanRequeuesPendingRows() throws Exception {
        GenerationRequestDTO request = request("shot_r", "静止");
        service.create(request, null);
        queue.drain(); // 模拟消息丢失

        worker.rescan();

        String taskId = tasks.listRecent(1).get(0).taskId();
        awaitTrue(() -> tasks.findById(taskId).orElseThrow().status().isTerminal(), 10_000);
        assertEquals(GenerationTaskStatus.SUCCEEDED, tasks.findById(taskId).orElseThrow().status());
    }

    /** cancel 终止 worker 循环：读到 CANCELLED 行即退出，不再轮询 provider。 */
    @Test
    void cancelledRowStopsWorkerLoop() throws Exception {
        videoAdapter.pollStatus = GenerationTaskStatus.RUNNING;
        GenerationTaskResponseDTO created = service.create(request("shot_x", "长镜头"), null);

        awaitTrue(() -> videoAdapter.pollCalls > 0, 10_000);
        service.cancel(created.taskId());
        int pollsAtCancel = videoAdapter.pollCalls;

        awaitTrue(() -> statusOf(lastEvent(created.taskId())).equals("cancelled"), 10_000);
        Thread.sleep(80);
        assertEquals(pollsAtCancel, videoAdapter.pollCalls);
        assertEquals(GenerationTaskStatus.CANCELLED,
                tasks.findById(created.taskId()).orElseThrow().status());
    }

    private String lastEvent(String taskId) {
        List<String> events = bus.eventsFor(taskId);
        return events.isEmpty() ? "" : events.get(events.size() - 1);
    }

    private String statusOf(String payload) {
        try {
            return json.readTree(payload).path("status").asText();
        } catch (Exception exception) {
            return "";
        }
    }

    private static void awaitTrue(BooleanSupplier condition, long timeoutMs) throws InterruptedException {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (!condition.getAsBoolean()) {
            if (System.currentTimeMillis() > deadline) {
                throw new AssertionError("condition not met within " + timeoutMs + "ms");
            }
            Thread.sleep(10);
        }
    }

    private GenerationRequestDTO request(String shotId, String prompt) {
        ObjectNode referencePackage = json.createObjectNode();
        ObjectNode shot = referencePackage.putObject("shot");
        shot.put("id", shotId);
        shot.put("prompt", prompt);
        shot.put("targetSeconds", 5);
        referencePackage.putArray("characters");
        referencePackage.putObject("scene");
        referencePackage.putArray("looseReferences");
        referencePackage.putObject("continuity");
        referencePackage.putArray("missingReferenceIds");
        return new GenerationRequestDTO("generation-request.v1", "project_demo", "idem-" + shotId,
                "agnes-video-2.5-flash", 1, referencePackage);
    }

    private static FeatureFlagCaseImpl featureFlags() {
        FeatureFlagRepository repo = new FeatureFlagRepository() {
            public Boolean findOverride(String key) { return true; }
            public FeatureFlagEntity findByKey(String key) { return null; }
            public List<FeatureFlagEntity> listAll() { return List.of(); }
            public void upsert(String key, boolean enabled, String updatedBy, Instant now) { }
        };
        return new FeatureFlagCaseImpl(repo, true, true, true, true);
    }

    private static AuditLogCaseImpl audit() {
        AuditLogRepository repo = new AuditLogRepository() {
            public void insert(AuditLogEntity log) { }
            public List<AuditLogEntity> list(String q, String actionPrefix, Instant from, Instant to,
                                             int limit, int offset) { return List.of(); }
            public long count(String q, String actionPrefix, Instant from, Instant to) { return 0; }
        };
        return new AuditLogCaseImpl(repo, new ObjectMapper(), new SimpleMeterRegistry(), () -> null);
    }

    private static ModelCatalogRepository catalog() {
        return new ModelCatalogRepository() {
            public List<Map<String, Object>> listEnabled(String modality) {
                return "video".equals(modality)
                        ? List.of(Map.of("id", "agnes-video-2.5-flash", "modality", "video"))
                        : List.of();
            }
            public Map<String, Object> findById(String id) { return null; }
            public String findMetadataJson(String id) { return null; }
        };
    }

    /** 本组 worker 用例不造冻结预留：对账扫描空转。 */
    private static CreditReservationRepository noFrozenReservations() {
        return new CreditReservationRepository() {
            public java.util.Optional<Reservation> find(String userId, String freezeRefType, String refId) {
                return java.util.Optional.empty();
            }
            public int insert(Reservation reservation) { return 0; }
            public int markSettled(String userId, String freezeRefType, String refId, Instant now) { return 0; }
            public int markRefunded(String userId, String freezeRefType, String refId, Instant now) { return 0; }
            public List<String> listFrozenRefs(String freezeRefType, Instant createdBefore, int limit) {
                return List.of();
            }
        };
    }

    private static IStudioAgentCase noAgentCase() {        return (IStudioAgentCase) java.lang.reflect.Proxy.newProxyInstance(
                GenerationJobWorkerTest.class.getClassLoader(),
                new Class<?>[] { IStudioAgentCase.class },
                (proxy, method, args) -> switch (method.getName()) {
                    case "deliverAsyncOperationResult" -> false;
                    case "sweepStaleRuns" -> 0;
                    case "listPendingAsync" -> null;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    /** 内存队列：LinkedBlockingQueue 取数 + ConcurrentHashMap 模拟 SETNX claim。 */
    private static final class FakeQueue implements GenerationJobQueue {
        private final LinkedBlockingQueue<String> queue = new LinkedBlockingQueue<>();
        private final List<String> enqueued = new CopyOnWriteArrayList<>();
        private final Set<String> claimed = ConcurrentHashMap.newKeySet();
        private final Map<String, Integer> claimAttempts = new ConcurrentHashMap<>();

        public void enqueue(String taskId) {
            enqueued.add(taskId);
            queue.offer(taskId);
        }

        public String take(Duration timeout) throws InterruptedException {
            return queue.poll(timeout.toMillis(), java.util.concurrent.TimeUnit.MILLISECONDS);
        }

        public boolean claim(String taskId, Duration ttl) {
            claimAttempts.merge(taskId, 1, Integer::sum);
            return claimed.add(taskId);
        }

        void drain() {
            queue.clear();
        }
    }

    private static final class RecordingBus implements GenerationEventBus {
        private final Map<String, List<String>> events = new ConcurrentHashMap<>();

        public void publish(String taskId, String snapshotJson) {
            events.computeIfAbsent(taskId, key -> new CopyOnWriteArrayList<>()).add(snapshotJson);
        }

        public AutoCloseable subscribe(String taskId, java.util.function.Consumer<String> listener) {
            return () -> { };
        }

        List<String> eventsFor(String taskId) {
            return events.getOrDefault(taskId, List.of());
        }
    }

    private static final class FakeVideoAdapter implements VideoGenerationAdapter {
        int submitCalls;
        int pollCalls;
        volatile boolean ranOnVirtualThread;
        volatile GenerationTaskStatus pollStatus = GenerationTaskStatus.SUCCEEDED;

        public String model() { return "agnes-video-2.5-flash"; }
        public boolean supports(String model) { return true; }
        public AdapterCapabilities capabilities() {
            return new AdapterCapabilities(true, true, true, true, true, 15, 4);
        }
        public SubmittedTask submit(io.github.lnyocly.zhiying.domain.generation.model.GenerationTask task) {
            ranOnVirtualThread = Thread.currentThread().isVirtual();
            submitCalls++;
            return new SubmittedTask("prov-1");
        }
        public ProviderTaskStatus poll(io.github.lnyocly.zhiying.domain.generation.model.GenerationTask task) {
            pollCalls++;
            if (pollStatus == GenerationTaskStatus.SUCCEEDED) {
                return new ProviderTaskStatus(GenerationTaskStatus.SUCCEEDED, task.providerTaskId(),
                        List.of(new ProviderCandidate("c1", "https://cdn.example/v.mp4", null, null,
                                5000L, Map.of(), null)),
                        null);
            }
            return new ProviderTaskStatus(pollStatus, task.providerTaskId(), List.of(),
                    new GenerationError("generation_provider_error", "still running", false));
        }
        public NormalizedCandidate normalizeCandidate(ProviderCandidate candidate) {
            return new NormalizedCandidate(candidate.candidateId(), candidate.videoUri(), null, null, null, Map.of());
        }
    }

    private static final class FakeStorage implements StorageService {

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            throw new UnsupportedOperationException();
        }
        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            return new StoredFile("storage://" + projectId + "/video/v.mp4", "sha-video", 2048, "v.mp4", "video/mp4");
        }
        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }
        public StoredContent read(String storageUri) { throw new UnsupportedOperationException(); }
        public void delete(String storageUri) { }
    }

    private static final class RecordingFinalizer implements ComposerSubmissionFinalizerPort {
        int succeededCalls;
        int failedCalls;
        public void onVideoTaskSucceeded(String submissionId, StorageService.StoredFile video) { succeededCalls++; }
        public void onVideoTaskFailed(String submissionId, String errorCode, String errorMessage) { failedCalls++; }
    }

    private static final class FakeAccounts implements CreditAccountRepository {
        public CreditAccountEntity findById(String userId) { return null; }
        public int upsert(String userId, int value, int held, Instant now) { return 1; }
        public int freeze(String userId, int amount, Instant now) { return 1; }
        public int settle(String userId, int amount, Instant now) { return 1; }
        public int refund(String userId, int amount, Instant now) { return 1; }
        public int deduct(String userId, int amount, Instant now) { return 1; }
        public int grant(String userId, int amount, Instant now) { return 1; }
        public List<CreditAccountEntity> listAll() { return List.of(); }
    }

    private static final class FakeLedger implements CreditLedgerRepository {
        public int insert(LedgerEntryEntity entry) { return 1; }
        public List<LedgerEntryEntity> listByUser(String userId, int limit) { return List.of(); }
        public int countByRef(String refType, String refId) { return 0; }
        public LedgerEntryEntity findByRef(String type, String refType, String refId) { return null; }
    }
}
