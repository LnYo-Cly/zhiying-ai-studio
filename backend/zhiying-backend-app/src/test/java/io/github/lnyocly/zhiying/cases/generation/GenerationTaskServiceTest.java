package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.GenerationProblem;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GenerationTaskServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private final Map<String, Boolean> flags = new HashMap<>();
    private final java.util.List<String> enqueued = new java.util.concurrent.CopyOnWriteArrayList<>();
    private final Map<String, java.util.function.Consumer<String>> subscriptions = new java.util.concurrent.ConcurrentHashMap<>();
    private InMemoryGenerationTaskRepository repository;
    private GenerationTaskCaseImpl service;

    @BeforeEach
    void setUp() {
        enqueued.clear();
        subscriptions.clear();
        repository = new InMemoryGenerationTaskRepository();
        service = new GenerationTaskCaseImpl(repository, objectMapper, featureFlags(), audit(), catalog(),
                () -> "user-1", fakeQueue(), fakeBus(), noAssetContent(), permissiveBilling(),
                new GenerationTerminalEffects(null, null, objectMapper));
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

    /** 本组不测计费：冻结永远成功、账本空转的真实 GenerationBilling。 */
    private GenerationBilling permissiveBilling() {
        io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository accounts =
                new io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository() {
                    public io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity findById(String userId) { return null; }
                    public int upsert(String userId, int value, int held, Instant now) { return 1; }
                    public int freeze(String userId, int amount, Instant now) { return 1; }
                    public int settle(String userId, int amount, Instant now) { return 1; }
                    public int refund(String userId, int amount, Instant now) { return 1; }
                    public int deduct(String userId, int amount, Instant now) { return 1; }
                    public int grant(String userId, int amount, Instant now) { return 1; }
                    public List<io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity> listAll() { return List.of(); }
                };
        io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository ledger =
                new io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository() {
                    public int insert(io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity entry) { return 1; }
                    public List<io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity> listByUser(String userId, int limit) { return List.of(); }
                    public int countByRef(String refType, String refId) { return 0; }
                    public io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity findByRef(String type, String refType, String refId) { return null; }
                };
        return new GenerationBilling(new io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl(accounts, ledger),
                ledger, catalog(), null);
    }

    private io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue fakeQueue() {
        return new io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue() {
            @Override
            public void enqueue(String taskId) {
                enqueued.add(taskId);
            }

            @Override
            public String take(java.time.Duration timeout) {
                return null;
            }

            @Override
            public boolean claim(String taskId, java.time.Duration ttl) {
                return true;
            }
        };
    }

    private io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus fakeBus() {
        return new io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus() {
            @Override
            public void publish(String taskId, String snapshotJson) {
                java.util.function.Consumer<String> listener = subscriptions.get(taskId);
                if (listener != null) listener.accept(snapshotJson);
            }

            @Override
            public AutoCloseable subscribe(String taskId, java.util.function.Consumer<String> listener) {
                subscriptions.put(taskId, listener);
                return () -> subscriptions.remove(taskId, listener);
            }
        };
    }

    /** Catalog-driven video models: the enabled list is what create() validates against. */
    private ModelCatalogRepository catalog() {
        return new ModelCatalogRepository() {
            @Override
            public List<Map<String, Object>> listEnabled(String modality) {
                if (!"video".equals(modality)) return List.of();
                return List.of(
                        Map.of("id", "agnes-video-2.5-flash", "modality", "video"),
                        Map.of("id", "video-model-mini", "modality", "video"));
            }

            @Override
            public Map<String, Object> findById(String id) {
                return null;
            }

            @Override
            public String findMetadataJson(String id) {
                return "video-model-mini".equals(id) ? "{\"defaultResolution\":\"720p\"}" : null;
            }
        };
    }

    @Test
    void acceptsCatalogVideoModel() {
        GenerationTaskResponseDTO created = service.create(
                requestWithModel("shot_agnes", "城市屋顶", "agnes-video-2.5-flash", "idem-agnes"), "idem-agnes");

        assertEquals("queued", created.status());
        assertEquals("agnes-video-2.5-flash", created.model());
    }

    @Test
    void rejectsModelMissingFromCatalog() {
        GenerationRequestDTO request =
                requestWithModel("shot_unknown", "未知模型", "no-such-video-model", "idem-unknown");

        assertThrows(GenerationProblem.class, () -> service.create(request, "idem-unknown"));
    }

    @Test
    void createsQueuedTaskAndReadsItBack() {
        GenerationTaskResponseDTO created = service.create(request("shot_01", "回头"), "idem-01");

        assertEquals("generation-task.v1", created.schemaVersion());
        assertEquals("queued", created.status());
        assertEquals(created.taskId(), service.get(created.taskId()).taskId());
    }

    @Test
    void replaysEquivalentIdempotentRequest() {
        GenerationRequestDTO request = request("shot_01", "回头");

        GenerationTaskResponseDTO first = service.create(request, "idem-01");
        GenerationTaskResponseDTO replay = service.create(request, "idem-01");

        assertEquals(first.taskId(), replay.taskId());
    }

    @Test
    void rejectsIdempotencyKeyReuseForDifferentRequest() {
        service.create(request("shot_01", "回头"), "idem-01");

        GenerationProblem problem = assertThrows(
                GenerationProblem.class,
                () -> service.create(request("shot_01", "向前走"), "idem-01")
        );

        assertEquals("generation_idempotency_conflict", problem.code());
    }

    @Test
    void rejectsUnresolvedReferencesBeforeProviderBoundary() {
        GenerationRequestDTO request = request("shot_01", "回头");
        ((ArrayNode) request.referencePackage().get("missingReferenceIds")).add("ref_missing");

        GenerationProblem problem = assertThrows(GenerationProblem.class, () -> service.create(request, "idem-01"));

        assertEquals("generation_invalid_reference", problem.code());
    }

    /** 画布只送 looseReferences；case 层把归属 assetId 归一成网关消费的 references[{url,assetId,refType}]，节点 ID 不作资产身份。 */
    @Test
    void mapsLooseReferencesOntoStrictReferencesForTheGateway() throws Exception {
        GenerationRequestDTO request = request("shot_01", "回头");
        ArrayNode loose = (ArrayNode) request.referencePackage().get("looseReferences");
        loose.addObject().put("id", "node-1").put("assetId", "ast_owned_a").put("type", "first_frame").put("uri", "https://cdn.example/a.png");
        loose.addObject().put("id", "node-2").put("type", "").put("uri", "https://cdn.example/b.png");
        loose.addObject().put("id", "node-3").put("type", "first_frame").put("uri", "");

        GenerationTaskResponseDTO created = service.create(request, "idem-01");

        com.fasterxml.jackson.databind.JsonNode references = objectMapper
                .readTree(repository.findById(created.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("references");
        assertEquals(2, references.size());
        assertEquals("https://cdn.example/a.png", references.get(0).path("url").asText());
        assertEquals("ast_owned_a", references.get(0).path("assetId").asText());
        assertNotEquals("node-1", references.get(0).path("assetId").asText());
        assertEquals("first_frame", references.get(0).path("refType").asText());
        assertEquals("reference", references.get(1).path("refType").asText());
    }

    /** shot 缺 resolution 时按模型目录 metadata.defaultResolution 注入。 */
    @Test
    void injectsCatalogDefaultResolutionWhenShotOmitsIt() throws Exception {
        GenerationTaskResponseDTO created = service.create(
                requestWithModel("shot_mini", "推近", "video-model-mini", "idem-mini"), "idem-mini");

        String resolution = objectMapper
                .readTree(repository.findById(created.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("shot").path("resolution").asText();
        assertEquals("720p", resolution);
    }

    @Test
    void keepsExplicitShotResolutionOverCatalogDefault() throws Exception {
        GenerationRequestDTO request = requestWithModel("shot_mini2", "推近", "video-model-mini", "idem-mini2");
        ((ObjectNode) request.referencePackage().get("shot")).put("resolution", "480p");

        GenerationTaskResponseDTO created = service.create(request, "idem-mini2");

        String resolution = objectMapper
                .readTree(repository.findById(created.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("shot").path("resolution").asText();
        assertEquals("480p", resolution);
    }

    @Test
    void leavesResolutionAbsentWhenCatalogHasNoDefault() throws Exception {
        GenerationTaskResponseDTO created = service.create(
                requestWithModel("shot_agnes2", "推近", "agnes-video-2.5-flash", "idem-agnes2"), "idem-agnes2");

        boolean hasResolution = objectMapper
                .readTree(repository.findById(created.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("shot").has("resolution");
        assertEquals(false, hasResolution);
    }

    @Test
    void agentIntentQueuesTaskAndMapsCatalogModel() {
        GenerationTaskResponseDTO task = service.createFromAgentIntent("ws_1", "agnes-video-2.5-flash", "一个转身镜头", "9:16", "ses_1:gen_a");

        assertEquals("queued", task.status());
        assertEquals("agnes-video-2.5-flash", task.model());
        assertEquals("ws_1", task.projectId());
    }

    @Test
    void agentIntentReplaysSameIntentKeyInsteadOfQueueingTwice() {
        GenerationTaskResponseDTO first = service.createFromAgentIntent("ws_1", "agnes-video-2.5-flash", "一个转身镜头", null, "ses_1:gen_a");
        GenerationTaskResponseDTO replay = service.createFromAgentIntent("ws_1", "agnes-video-2.5-flash", "一个转身镜头", null, "ses_1:gen_a");

        assertEquals(first.taskId(), replay.taskId());

        GenerationTaskResponseDTO other = service.createFromAgentIntent("ws_1", "agnes-video-2.5-flash", "一个转身镜头", null, "ses_1:gen_b");
        assertNotEquals(first.taskId(), other.taskId());
    }

    @Test
    void agentIntentDefaultsToAgnesVideoAndRejectsRetiredVocabulary() {
        assertEquals("agnes-video-2.5-flash",
                service.createFromAgentIntent("ws_1", null, "p", null, "k2").model());
        assertThrows(GenerationProblem.class,
                () -> service.createFromAgentIntent("ws_1", "kling-v2", "p", null, "k1"));
        assertThrows(GenerationProblem.class,
                () -> service.createFromAgentIntent("ws_1", "seedance", "p", null, "k3"));
    }

    @Test
    void returnsNotFoundForUnknownTask() {
        GenerationProblem problem = assertThrows(GenerationProblem.class, () -> service.get("gen_missing"));

        assertEquals("generation_task_not_found", problem.code());
    }

    @Test
    void writesAuthenticatedUserAsTaskOwner() {
        GenerationTaskResponseDTO created = service.create(request("shot_01", "回头"), "idem-01");

        assertEquals("user-1", repository.findById(created.taskId()).orElseThrow().ownerUserId());
    }

    /** 用户面 get 必须挡他人任务；一律 404 不泄露存在性。 */
    @Test
    void rejectsCrossUserReadWithNotFound() {
        repository.save(taskOwnedBy("gen_other", "user-2"));

        GenerationProblem problem = assertThrows(GenerationProblem.class, () -> service.get("gen_other"));

        assertEquals("generation_task_not_found", problem.code());
    }

    /** 历史无 owner 行视为遗留共享数据，仍可读。 */
    @Test
    void allowsReadOfLegacyTaskWithoutOwner() {
        repository.save(taskOwnedBy("gen_legacy", null));

        assertEquals("gen_legacy", service.get("gen_legacy").taskId());
    }

    private io.github.lnyocly.zhiying.domain.generation.model.GenerationTask taskOwnedBy(String taskId, String ownerUserId) {
        Instant now = Instant.now();
        return new io.github.lnyocly.zhiying.domain.generation.model.GenerationTask(
                taskId, "project_demo", "shot_x", "seedance", 1, "idem-x", "fp", null, "{}",
                ownerUserId, io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus.QUEUED,
                null, List.of(), null, now, now, null, 0, null);
    }

    @Test
    void generationKillSwitchRejectsCreate() {
        flags.put(FeatureFlagCaseImpl.GENERATION_API, false);

        GenerationProblem problem = assertThrows(GenerationProblem.class,
                () -> service.create(request("shot_01", "回头"), "idem-01"));

        assertEquals("generation_api_disabled", problem.code());
    }

    /** W4a：主 API 只编排——create 落库后投递队列，幂等重放不再二次投递。 */
    @Test
    void createEnqueuesJobForWorkerAndReplayDoesNotDuplicate() {
        GenerationTaskResponseDTO created = service.create(request("shot_q", "推近"), null);
        assertEquals(1, enqueued.size());
        assertEquals(created.taskId(), enqueued.get(0));

        service.create(request("shot_q", "推近"), null);
        assertEquals(1, enqueued.size());
    }

    /** SSE 断线重连语义：终态任务直接返回终态快照且不挂订阅。 */
    @Test
    void streamEventsDeliversTerminalSnapshotWithoutSubscription() {
        GenerationTaskResponseDTO created = service.create(request("shot_t", "拉远"), null);
        repository.cancel(created.taskId());

        java.util.List<String> received = new java.util.ArrayList<>();
        io.github.lnyocly.zhiying.cases.generation.GenerationEventStream stream =
                service.streamEvents(created.taskId(), received::add);

        assertEquals("cancelled", stream.snapshot().status());
        assertEquals(true, stream.terminal());
        assertEquals(null, stream.liveUpdates());
        assertEquals(false, subscriptions.containsKey(created.taskId()));
    }

    /** 非终态任务挂订阅，事件总线投递原样到达 listener。 */
    @Test
    void streamEventsSubscribesNonTerminalAndRelaysPayloads() {
        GenerationTaskResponseDTO created = service.create(request("shot_s", "环绕"), null);

        java.util.List<String> received = new java.util.ArrayList<>();
        io.github.lnyocly.zhiying.cases.generation.GenerationEventStream stream =
                service.streamEvents(created.taskId(), received::add);

        assertEquals("queued", stream.snapshot().status());
        assertEquals(false, stream.terminal());
        assertNotEquals(null, stream.liveUpdates());

        subscriptions.get(created.taskId()).accept("{\"status\":\"running\"}");
        assertEquals(1, received.size());
        assertEquals("{\"status\":\"running\"}", received.get(0));
    }

    /** 事件流复用 get() 归属语义：他人任务一律 404。 */
    @Test
    void streamEventsRejectsCrossUserWithNotFound() {
        repository.save(taskOwnedBy("gen_other_stream", "user-2"));

        GenerationProblem problem = assertThrows(GenerationProblem.class,
                () -> service.streamEvents("gen_other_stream", payload -> { }));

        assertEquals("generation_task_not_found", problem.code());
    }

    /** cancel 复用 get() 归属语义：他人任务一律 404。 */
    @Test
    void cancelRejectsCrossUserWithNotFound() {
        repository.save(taskOwnedBy("gen_other_cancel", "user-2"));

        GenerationProblem problem = assertThrows(GenerationProblem.class,
                () -> service.cancel("gen_other_cancel"));

        assertEquals("generation_task_not_found", problem.code());
        assertEquals("queued",
                repository.findById("gen_other_cancel").orElseThrow().status().value());
    }

    /** cancel 广播终态快照：在线订阅方即时收敛，无需等 worker 读行。 */
    @Test
    void cancelPublishesTerminalSnapshotToSubscribers() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_c", "静止"), null);
        java.util.List<String> received = new java.util.ArrayList<>();
        service.streamEvents(created.taskId(), received::add);

        service.cancel(created.taskId());

        assertEquals(1, received.size());
        assertEquals("cancelled",
                objectMapper.readTree(received.get(0)).path("status").asText());
    }

    /** 并发竞态回归：首次读出非终态、订阅窗口内任务转为终态时，必须复读出终态并立即关闭订阅句柄。 */
    @Test
    void streamEventsClosesSubscriptionWhenTaskTurnsTerminalDuringSubscribe() {
        java.util.concurrent.atomic.AtomicInteger closeCalls = new java.util.concurrent.atomic.AtomicInteger();
        io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus racingBus =
                new io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus() {
                    @Override
                    public void publish(String taskId, String snapshotJson) { }

                    @Override
                    public AutoCloseable subscribe(String taskId, java.util.function.Consumer<String> listener) {
                        // 模拟 worker/cancel 在首次读与订阅之间将任务推进至终态
                        repository.cancel(taskId);
                        return closeCalls::incrementAndGet;
                    }
                };
        GenerationTaskCaseImpl racingService = new GenerationTaskCaseImpl(
                repository, objectMapper, featureFlags(), audit(), catalog(),
                () -> "user-1", fakeQueue(), racingBus, noAssetContent(), permissiveBilling(),
                new GenerationTerminalEffects(null, null, objectMapper));
        GenerationTaskResponseDTO created = racingService.create(request("shot_race", "推镜"), null);

        GenerationEventStream stream = racingService.streamEvents(created.taskId(), payload -> { });

        assertEquals(true, stream.terminal(), "复读终态必须收敛为 terminal=true，避免客户端悬挂等待");
        assertEquals("cancelled", stream.snapshot().status());
        assertEquals(null, stream.liveUpdates());
        assertEquals(1, closeCalls.get(), "竞态提前退出的订阅句柄必须立即关闭");
    }

    private FeatureFlagCaseImpl featureFlags() {
        FeatureFlagRepository repo = new FeatureFlagRepository() {
            @Override
            public Boolean findOverride(String key) { return flags.get(key); }
            @Override
            public FeatureFlagEntity findByKey(String key) { return null; }
            @Override
            public List<FeatureFlagEntity> listAll() { return List.of(); }
            @Override
            public void upsert(String key, boolean enabled, String updatedBy, Instant now) { }
        };
        return new FeatureFlagCaseImpl(repo, true, true, true, true);
    }

    private AuditLogCaseImpl audit() {
        AuditLogRepository repo = new AuditLogRepository() {
            @Override
            public void insert(AuditLogEntity log) { }
            @Override
            public List<AuditLogEntity> list(String q, String actionPrefix, Instant from, Instant to, int limit, int offset) { return List.of(); }
            @Override
            public long count(String q, String actionPrefix, Instant from, Instant to) { return 0; }
        };
        return new AuditLogCaseImpl(repo, objectMapper, new SimpleMeterRegistry(), () -> null);
    }

    private GenerationRequestDTO request(String shotId, String prompt) {
        return requestWithModel(shotId, prompt, "agnes-video-2.5-flash", "idem-01");
    }

    // ---- C3：视频生成的项目级高成本动作策略 ----

    @Test
    void restrictedEditorCannotQueueVideoGeneration() {
        service = serviceWithPolicy(ProjectRepository.ROLE_EDITOR, new ProjectActionPolicy(true, false));

        ApiProblem denied = assertThrows(ApiProblem.class,
                () -> service.create(requestWithModel("shot_policy", "受限", "agnes-video-2.5-flash", "idem-policy"),
                        "idem-policy"));

        assertEquals("project_action_restricted", denied.code());
        assertTrue(enqueued.isEmpty(), "被策略拦下的请求不得入队");
    }

    @Test
    void ownerAndProjectsWithoutRoleRelationKeepWorking() {
        service = serviceWithPolicy(ProjectRepository.ROLE_OWNER, new ProjectActionPolicy(false, false));
        assertEquals("queued", service.create(
                requestWithModel("shot_owner", "所有者", "agnes-video-2.5-flash", "idem-owner"), "idem-owner").status());

        service = serviceWithPolicy(null, new ProjectActionPolicy(false, false));
        assertEquals("queued", service.create(
                requestWithModel("shot_async", "异步 worker", "agnes-video-2.5-flash", "idem-async"), "idem-async").status(),
                "无角色关系的合成项目/遗留夹具沿用既有语义");
    }

    @Test
    void distinctIdempotencyKeysExecuteConcurrentlyOnVirtualThreads() throws Exception {
        var bothEntered = new java.util.concurrent.CountDownLatch(2);
        var barrierPassed = new java.util.concurrent.atomic.AtomicBoolean(false);
        var concurrentRepo = new InMemoryGenerationTaskRepository() {
            @Override
            public boolean insertIfAbsent(io.github.lnyocly.zhiying.domain.generation.model.GenerationTask task) {
                bothEntered.countDown();
                try {
                    if (bothEntered.await(2, java.util.concurrent.TimeUnit.SECONDS)) {
                        barrierPassed.set(true);
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return super.insertIfAbsent(task);
            }
        };
        GenerationTaskCaseImpl concurrentService = new GenerationTaskCaseImpl(
                concurrentRepo, objectMapper, featureFlags(), audit(), catalog(),
                () -> "user-1", fakeQueue(), fakeBus(), noAssetContent(), permissiveBilling(),
                new GenerationTerminalEffects(null, null, objectMapper));

        try (var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
            var first = pool.submit(() -> concurrentService.create(
                    requestWithModel("shot_p1", "并发一", "agnes-video-2.5-flash", "idem-parallel-1"), "idem-parallel-1"));
            var second = pool.submit(() -> concurrentService.create(
                    requestWithModel("shot_p2", "并发二", "agnes-video-2.5-flash", "idem-parallel-2"), "idem-parallel-2"));
            assertNotEquals(first.get(5, java.util.concurrent.TimeUnit.SECONDS).taskId(),
                    second.get(5, java.util.concurrent.TimeUnit.SECONDS).taskId());
        }
        assertTrue(barrierPassed.get(), "不同幂等键的创建请求不得被全局锁串行化");
        assertEquals(2, enqueued.size());
    }

    @Test
    void concurrentMultiInstanceInsertRaceRefundsLoserAndReturnsWinner() {
        var refunds = new java.util.concurrent.atomic.AtomicInteger();
        var racingRepo = new InMemoryGenerationTaskRepository() {
            @Override
            public boolean insertIfAbsent(io.github.lnyocly.zhiying.domain.generation.model.GenerationTask task) {
                // 模拟另一副本在 findByIdempotency 之后、insertIfAbsent 之前抢先落库同一幂等键
                var winner = new io.github.lnyocly.zhiying.domain.generation.model.GenerationTask(
                        "gen_remote_winner", task.projectId(), task.shotId(), task.model(),
                        task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(),
                        task.reuseFingerprint(), task.requestPayloadJson(), task.ownerUserId(),
                        io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus.QUEUED,
                        null, List.of(), null, task.createdAt(), task.updatedAt(), null, 0, null);
                super.insertIfAbsent(winner);
                return false;
            }
        };
        var ledger = new io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository() {
            private final Map<String, io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity> entries = new java.util.concurrent.ConcurrentHashMap<>();
            public int insert(io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity entry) {
                entries.put(entry.getType() + ":" + entry.getRefType() + ":" + entry.getRefId(), entry);
                return 1;
            }
            public List<io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity> listByUser(String userId, int limit) { return List.of(); }
            public int countByRef(String refType, String refId) {
                return (int) entries.values().stream()
                        .filter(e -> refType.equals(e.getRefType()) && refId.equals(e.getRefId())).count();
            }
            public io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity findByRef(String type, String refType, String refId) {
                return entries.get(type + ":" + refType + ":" + refId);
            }
        };
        ModelCatalogRepository pricedCatalog = new ModelCatalogRepository() {
            @Override
            public List<Map<String, Object>> listEnabled(String modality) {
                return catalog().listEnabled(modality);
            }
            @Override
            public Map<String, Object> findById(String id) {
                return "agnes-video-2.5-flash".equals(id)
                        ? Map.of("id", id, "modality", "video", "credit_cost", 5) : null;
            }
            @Override
            public String findMetadataJson(String id) { return null; }
        };
        var trackingBilling = new GenerationBilling(
                new io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl(
                        new io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository() {
                            public io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity findById(String userId) { return null; }
                            public int upsert(String userId, int value, int held, Instant now) { return 1; }
                            public int freeze(String userId, int amount, Instant now) { return 1; }
                            public int settle(String userId, int amount, Instant now) { return 1; }
                            public int refund(String userId, int amount, Instant now) { refunds.incrementAndGet(); return 1; }
                            public int deduct(String userId, int amount, Instant now) { return 1; }
                            public int grant(String userId, int amount, Instant now) { return 1; }
                            public List<io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity> listAll() { return List.of(); }
                        },
                        ledger),
                ledger, pricedCatalog, null);
        GenerationTaskCaseImpl racingService = new GenerationTaskCaseImpl(
                racingRepo, objectMapper, featureFlags(), audit(), pricedCatalog,
                () -> "user-1", fakeQueue(), fakeBus(), noAssetContent(), trackingBilling,
                new GenerationTerminalEffects(null, null, objectMapper));

        GenerationTaskResponseDTO response = racingService.create(
                requestWithModel("shot_race", "跨实例竞态", "agnes-video-2.5-flash", "idem-race"), "idem-race");

        assertEquals("gen_remote_winner", response.taskId(), "竞态落败方应幂等返回胜出任务");
        assertTrue(enqueued.isEmpty(), "竞态落败方不得重复入队");
        assertEquals(1, refunds.get(), "竞态落败方必须退回自己的预冻结积分");
    }

    private GenerationTaskCaseImpl serviceWithPolicy(String role, ProjectActionPolicy policy) {
        ProjectRepository projects = new ProjectRepository() {
            public List<io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }
            public io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity findOwned(String id, String ownerUserId) { return null; }
            public int insert(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity project) { return 1; }
            public int updateOwned(io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity project) { return 1; }
            public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
            public String findRole(String projectId, String userId) {
                return role != null && "project_demo".equals(projectId) && "user-1".equals(userId) ? role : null;
            }
            public ProjectActionPolicy findActionPolicy(String projectId) { return policy; }
        };
        return new GenerationTaskCaseImpl(repository, objectMapper, featureFlags(), audit(), catalog(),
                () -> "user-1", fakeQueue(), fakeBus(), noAssetContent(), permissiveBilling(),
                new GenerationTerminalEffects(null, null, objectMapper),
                new ProjectAccessGuard(projects, () -> "user-1"));
    }

    private GenerationRequestDTO requestWithModel(String shotId, String prompt, String model, String idempotencyKey) {
        ObjectNode referencePackage = objectMapper.createObjectNode();
        ObjectNode shot = referencePackage.putObject("shot");
        shot.put("id", shotId);
        shot.put("prompt", prompt);
        shot.put("targetSeconds", 5);
        referencePackage.putArray("characters");
        referencePackage.putObject("scene");
        referencePackage.putArray("looseReferences");
        referencePackage.putObject("continuity");
        referencePackage.putArray("missingReferenceIds");
        return new GenerationRequestDTO("generation-request.v1", "project_demo", idempotencyKey, model, 3, referencePackage);
    }
}
