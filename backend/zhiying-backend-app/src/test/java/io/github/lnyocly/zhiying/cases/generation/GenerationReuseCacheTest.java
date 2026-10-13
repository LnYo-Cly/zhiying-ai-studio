package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

/**
 * W4b 回归组：同语义生成请求命中既有成功产物时直返、不入队——队列是 provider 调用的唯一入口，
 * 不入队即不调 provider。复用身份由「归属资产的服务端内容哈希」决定，而不是投递 URL：
 * 同一内容换签名/换对象 key 仍命中，内容变化、解析不出归属、跨用户/跨项目、失败/未完成行一律 miss；
 * 只有仍可用（对象行未删）的持久化产物才可复用，转存失败保留的 provider URL 永不复用。
 * references 顺序是生成输入，顺序变化必须 miss。
 */
class GenerationReuseCacheTest {

    private static final String MODEL = "agnes-video-2.5-flash";

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private final List<String> enqueued = new ArrayList<>();
    private final FakeAssetContent assetContent = new FakeAssetContent();
    private InMemoryGenerationTaskRepository repository;
    private GenerationTaskCaseImpl service;
    private int idemSeq = 0;

    @BeforeEach
    void setUp() {
        enqueued.clear();
        idemSeq = 0;
        assetContent.owned.clear();
        assetContent.available.clear();
        repository = new InMemoryGenerationTaskRepository();
        service = new GenerationTaskCaseImpl(repository, objectMapper, featureFlags(), audit(), catalog(),
                () -> "user-1", fakeQueue(), fakeBus(), assetContent, permissiveBilling(),
                new GenerationTerminalEffects(null, null, objectMapper));
    }

    /** 命中：同 project+user 同语义二次请求直返既有成功产物，队列不再新增条目。 */
    @Test
    void reusesSucceededOutputWithoutEnqueueingAgain() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png?sig=1"))));
        succeed(first.taskId(), "sha-a");

        GenerationTaskResponseDTO replay = create(request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png?sig=1"))));

        assertEquals(first.taskId(), replay.taskId());
        assertEquals("succeeded", replay.status());
        assertEquals("storage://object/sha-a", replay.candidates().get(0).videoUri());
        assertEquals(1, enqueued.size());
    }

    /** 同内容换投递身份不击穿：签名刷新（同 assetId 新 URL）仍命中。 */
    @Test
    void renewedDeliveryUrlForSameAssetReuses() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5,
                List.of(ref("ast_a", "https://storage.example/a.png?X-Amz-Signature=aaa&X-Amz-Date=20261003T000000Z"))));
        succeed(first.taskId(), "sha-a");

        GenerationTaskResponseDTO replay = create(request("同一个镜头", 5,
                List.of(ref("ast_a", "https://storage.example/a.png?X-Amz-Signature=bbb&X-Amz-Date=20261004T000000Z"))));

        assertEquals(first.taskId(), replay.taskId());
        assertEquals(1, enqueued.size());
    }

    /** 同内容换归属资产（重新上传/换对象 key，内容哈希不变）仍命中。 */
    @Test
    void alternateOwnedAssetWithSameContentReuses() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.owned.put("ast_a2", "sha-a");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png"))));
        succeed(first.taskId(), "sha-a");

        GenerationTaskResponseDTO replay = create(request("同一个镜头", 5, List.of(ref("ast_a2", "https://storage.example/a2.png"))));

        assertEquals(first.taskId(), replay.taskId());
        assertEquals(1, enqueued.size());
    }

    /** 输入内容变化（内容哈希不同）不复用。 */
    @Test
    void changedInputContentMissesReuse() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.owned.put("ast_b", "sha-b");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png"))));
        succeed(first.taskId(), "sha-a");

        GenerationTaskResponseDTO changed = create(request("同一个镜头", 5, List.of(ref("ast_b", "https://storage.example/b.png"))));

        assertNotEquals(first.taskId(), changed.taskId());
        assertEquals("queued", changed.status());
        assertEquals(2, enqueued.size());
    }

    /**
     * 归属解析不出来的输入保守 miss：客户端只给 URL / 他人资产 ID 时，绝不退回 URL 比较，
     * 因此「同 URL 不同内容」不可能假命中。
     */
    @Test
    void unresolvedOwnedInputMissesConservatively() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png"))));
        succeed(first.taskId(), "sha-a");

        GenerationTaskResponseDTO foreign = create(request("同一个镜头", 5, List.of(ref("ast_foreign", "https://storage.example/a.png"))));
        GenerationTaskResponseDTO noAssetId = create(request("同一个镜头", 5, List.of(ref(null, "https://storage.example/a.png"))));

        assertNotEquals(first.taskId(), foreign.taskId());
        assertNotEquals(first.taskId(), noAssetId.taskId());
        assertEquals(3, enqueued.size());
    }

    /** 展示字段（title/index）不是生成输入，不击穿复用。 */
    @Test
    void presentationFieldsDoNotBreakReuse() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png"))));
        succeed(first.taskId(), "sha-a");

        GenerationRequestDTO repeated = request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png")));
        ObjectNode shot = (ObjectNode) repeated.referencePackage().get("shot");
        shot.put("title", "改了个标题");
        shot.put("index", 3);

        assertEquals(first.taskId(), create(repeated).taskId());
        assertEquals(1, enqueued.size());
    }

    /** references 保序：first_frame 的命中顺序改变上游入参，顺序互换必须 miss。 */
    @Test
    void reorderedInputReferencesMissReuse() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.owned.put("ast_b", "sha-b");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5,
                List.of(ref("ast_a", "https://storage.example/a.png"), ref("ast_b", "https://storage.example/b.png"))));
        succeed(first.taskId(), "sha-a");

        GenerationTaskResponseDTO swapped = create(request("同一个镜头", 5,
                List.of(ref("ast_b", "https://storage.example/b.png"), ref("ast_a", "https://storage.example/a.png"))));

        assertNotEquals(first.taskId(), swapped.taskId());
        assertEquals(2, enqueued.size());
    }

    /** 参数任一变化（提示词/时长/画幅/清晰度/候选数/模型）都产生新指纹，miss 复用。 */
    @Test
    void changedParametersMissReuse() {
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO base = create(request(MODEL, "同一个镜头", 5, "16:9", "720p", 1, List.of()));
        succeed(base.taskId(), "sha-a");

        List<GenerationTaskResponseDTO> misses = List.of(
                create(request(MODEL, "另一个镜头", 5, "16:9", "720p", 1, List.of())),
                create(request(MODEL, "同一个镜头", 6, "16:9", "720p", 1, List.of())),
                create(request(MODEL, "同一个镜头", 5, "9:16", "720p", 1, List.of())),
                create(request(MODEL, "同一个镜头", 5, "16:9", "1080p", 1, List.of())),
                create(request(MODEL, "同一个镜头", 5, "16:9", "720p", 2, List.of())),
                create(request("video-model-mini", "同一个镜头", 5, "16:9", "720p", 1, List.of())));

        for (GenerationTaskResponseDTO miss : misses) {
            assertNotEquals(base.taskId(), miss.taskId());
            assertEquals("queued", miss.status());
        }
        assertEquals(7, enqueued.size());
    }

    /** 跨用户不共享：相同语义请求在另一属主下必须新建任务。 */
    @Test
    void crossUserCannotReuseSucceededOutput() {
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of()));
        succeed(first.taskId(), "sha-a");
        assetContent.available.add("sha-a");

        GenerationRequestDTO other = request("同一个镜头", 5, List.of());
        GenerationTaskResponseDTO second = service.create(other, other.idempotencyKey(), "user-2");

        assertNotEquals(first.taskId(), second.taskId());
        assertEquals("queued", second.status());
        assertEquals(2, enqueued.size());
    }

    /** 跨项目不共享：复用域限定 project+user（Kimu 渲染缓存同域限定）。 */
    @Test
    void crossProjectCannotReuseSucceededOutput() {
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of()));
        succeed(first.taskId(), "sha-a");
        assetContent.available.add("sha-a");

        GenerationTaskResponseDTO second = create(request("project_other", MODEL, "同一个镜头", 5, "16:9", null, 1, List.of()));

        assertNotEquals(first.taskId(), second.taskId());
        assertEquals(2, enqueued.size());
    }

    /** 未完成（pending）的行不是既有产物，不得复用：两条并发同语义请求各自入队。 */
    @Test
    void pendingTaskIsNotReused() {
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of()));

        GenerationTaskResponseDTO second = create(request("同一个镜头", 5, List.of()));

        assertNotEquals(first.taskId(), second.taskId());
        assertEquals(2, enqueued.size());
    }

    /** 失败行不得复用，重试请求必须重新入队。 */
    @Test
    void failedTaskIsNotReused() {
        GenerationTaskResponseDTO first = create(request("同一个镜头", 5, List.of()));
        fail(first.taskId());

        GenerationTaskResponseDTO second = create(request("同一个镜头", 5, List.of()));

        assertNotEquals(first.taskId(), second.taskId());
        assertEquals(2, enqueued.size());
    }

    /**
     * 失效/未持久化产物不复用：转存失败保留的 provider URL（无内容哈希）会过期；对象行被
     * 引用计数删除后内容哈希不再可用——两者都必须 miss 并走普通生成。
     */
    @Test
    void unavailableOutputMissesReuse() {
        GenerationTaskResponseDTO providerUrl = create(request("外链镜头", 5, List.of()));
        succeedWithProviderUrl(providerUrl.taskId(), "https://cdn.example/v.mp4");

        GenerationTaskResponseDTO deleted = create(request("已删镜头", 5, List.of()));
        succeed(deleted.taskId(), "sha-gone");

        assertNotEquals(providerUrl.taskId(), create(request("外链镜头", 5, List.of())).taskId());
        assertNotEquals(deleted.taskId(), create(request("已删镜头", 5, List.of())).taskId());
        assertEquals(4, enqueued.size());
    }

    /**
     * Agent request_generation 同样吃复用：同 session 相同 prompt/model/ratio 的第二次请求
     * （新 waitId → 新 intentKey）返回既有终态任务。调用方（工具/审批）必须按终态同步收尾。
     */
    @Test
    void agentIntentReusesSucceededOutput() {
        GenerationTaskResponseDTO first = service.createFromAgentIntent("project_demo", MODEL, "转身镜头", "9:16", "ses_1:w1");
        succeed(first.taskId(), "sha-agent");
        assetContent.available.add("sha-agent");

        GenerationTaskResponseDTO replay = service.createFromAgentIntent("project_demo", MODEL, "转身镜头", "9:16", "ses_1:w2");

        assertEquals(first.taskId(), replay.taskId());
        assertEquals("succeeded", replay.status());
        assertEquals(1, enqueued.size());
    }

    /**
     * 反事实回归：loose.id 是画布节点身份，绝不能当作归属资产身份。首单按旧画布风格
     * 把归属资产 ID 放进 id（两种实现下都可复用），随后只把资产 ID 放进 id、不给 assetId——
     * 旧实现读 id 会假命中，本实现必须保守 miss。
     */
    @Test
    void nodeIdIsNotUsedAsAssetIdentity() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.available.add("sha-a");
        GenerationRequestDTO seeded = request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png")));
        ((ObjectNode) ((ArrayNode) seeded.referencePackage().path("looseReferences")).get(0)).put("id", "ast_a");
        GenerationTaskResponseDTO first = create(seeded);
        succeed(first.taskId(), "sha-a");

        GenerationRequestDTO forged = request("同一个镜头", 5, List.of(ref(null, "https://storage.example/a.png")));
        ((ObjectNode) ((ArrayNode) forged.referencePackage().path("looseReferences")).get(0)).put("id", "ast_a");

        GenerationTaskResponseDTO result = create(forged);

        assertNotEquals(first.taskId(), result.taskId());
        assertEquals("queued", result.status());
        assertEquals(2, enqueued.size());
    }

    /** 归属身份只看 assetId：同一资产、不同画布节点 ID 仍命中，不再次入队。 */
    @Test
    void distinctNodeIdsWithSameAssetReuse() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.available.add("sha-a");
        GenerationRequestDTO firstRequest = request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png")));
        ((ObjectNode) ((ArrayNode) firstRequest.referencePackage().path("looseReferences")).get(0)).put("id", "node_canvas_1");
        GenerationTaskResponseDTO first = create(firstRequest);
        succeed(first.taskId(), "sha-a");

        GenerationRequestDTO secondRequest = request("同一个镜头", 5, List.of(ref("ast_a", "https://storage.example/a.png")));
        ((ObjectNode) ((ArrayNode) secondRequest.referencePackage().path("looseReferences")).get(0)).put("id", "node_canvas_2");
        GenerationTaskResponseDTO replay = create(secondRequest);

        assertEquals(first.taskId(), replay.taskId());
        assertEquals("succeeded", replay.status());
        assertEquals(1, enqueued.size());
    }

    private record Ref(String assetId, String uri) {
    }

    private static Ref ref(String assetId, String uri) {
        return new Ref(assetId, uri);
    }

    private GenerationTaskResponseDTO create(GenerationRequestDTO request) {
        return service.create(request, request.idempotencyKey());
    }

    private void succeed(String taskId, String contentHash) {
        GenerationTask task = repository.findById(taskId).orElseThrow();
        List<GenerationCandidate> candidates = List.of(new GenerationCandidate("c0", GenerationTaskStatus.SUCCEEDED,
                "storage://object/" + contentHash, null, null, 5000L, task.model(), Map.of(), contentHash));
        finish(task, candidates);
    }

    private void succeedWithProviderUrl(String taskId, String providerUrl) {
        GenerationTask task = repository.findById(taskId).orElseThrow();
        List<GenerationCandidate> candidates = List.of(new GenerationCandidate("c0", GenerationTaskStatus.SUCCEEDED,
                providerUrl, null, null, 5000L, task.model(), Map.of(), null));
        finish(task, candidates);
    }

    private void finish(GenerationTask task, List<GenerationCandidate> candidates) {
        Instant now = Instant.now();
        repository.save(new GenerationTask(task.taskId(), task.projectId(), task.shotId(), task.model(),
                task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(), task.reuseFingerprint(),
                task.requestPayloadJson(), task.ownerUserId(), GenerationTaskStatus.SUCCEEDED, "provider-task-1",
                candidates, null, task.createdAt(), now, now, task.attemptCount(), null));
    }

    private void fail(String taskId) {
        GenerationTask task = repository.findById(taskId).orElseThrow();
        Instant now = Instant.now();
        repository.save(new GenerationTask(task.taskId(), task.projectId(), task.shotId(), task.model(),
                task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(), task.reuseFingerprint(),
                task.requestPayloadJson(), task.ownerUserId(), GenerationTaskStatus.FAILED, "provider-task-1",
                task.candidates(), null, task.createdAt(), now, now, task.attemptCount(), null));
    }

    private GenerationRequestDTO request(String prompt, int seconds, List<Ref> references) {
        return request("project_demo", MODEL, prompt, seconds, "16:9", null, 1, references);
    }

    private GenerationRequestDTO request(String model, String prompt, int seconds, String ratio,
                                         String resolution, int candidateCount, List<Ref> references) {
        return request("project_demo", model, prompt, seconds, ratio, resolution, candidateCount, references);
    }

    private GenerationRequestDTO request(String projectId, String model, String prompt, int seconds, String ratio,
                                         String resolution, int candidateCount, List<Ref> references) {
        ObjectNode referencePackage = objectMapper.createObjectNode();
        ObjectNode shot = referencePackage.putObject("shot");
        shot.put("id", "shot_reuse");
        shot.put("prompt", prompt);
        shot.put("targetSeconds", seconds);
        if (ratio != null) shot.put("aspectRatio", ratio);
        if (resolution != null) shot.put("resolution", resolution);
        referencePackage.putArray("characters");
        referencePackage.putObject("scene");
        ArrayNode loose = referencePackage.putArray("looseReferences");
        for (int i = 0; i < references.size(); i++) {
            Ref reference = references.get(i);
            ObjectNode node = loose.addObject();
            node.put("id", "node_" + (i + 1));
            if (reference.assetId() != null) node.put("assetId", reference.assetId());
            node.put("type", i == 0 ? "first_frame" : "reference");
            node.put("uri", reference.uri());
        }
        referencePackage.putObject("continuity");
        referencePackage.putArray("missingReferenceIds");
        return new GenerationRequestDTO("generation-request.v1", projectId, "idem-" + (++idemSeq), model,
                candidateCount, referencePackage);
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

    /** 本组测复用而非计费：冻结永远成功、账本空转的真实 GenerationBilling。 */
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

    private io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus fakeBus() {
        return new io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus() {
            @Override
            public void publish(String taskId, String snapshotJson) { }

            @Override
            public AutoCloseable subscribe(String taskId, java.util.function.Consumer<String> listener) {
                return () -> { };
            }
        };
    }

    private ModelCatalogRepository catalog() {
        return new ModelCatalogRepository() {
            @Override
            public List<Map<String, Object>> listEnabled(String modality) {
                if (!"video".equals(modality)) return List.of();
                return List.of(
                        Map.of("id", MODEL, "modality", "video"),
                        Map.of("id", "video-model-mini", "modality", "video"));
            }

            @Override
            public Map<String, Object> findById(String id) {
                return null;
            }
        };
    }

    private FeatureFlagCaseImpl featureFlags() {
        FeatureFlagRepository repo = new FeatureFlagRepository() {
            @Override
            public Boolean findOverride(String key) { return null; }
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

    /** 服务端内容身份：归属校验后给内容哈希；对象行删除后内容哈希不再可用。 */
    private static final class FakeAssetContent implements AssetContentReader {
        final Map<String, String> owned = new HashMap<>();
        final Set<String> available = new HashSet<>();

        @Override
        public StorageService.StoredContent read(String projectId, String assetId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public String ownedContentHash(String projectId, String ownerUserId, String assetId, String assetFileId) {
            return assetId == null ? null : owned.get(assetId);
        }

        @Override
        public StorageService.StoredFile availableStoredFile(String contentHash) {
            if (contentHash == null || !available.contains(contentHash)) return null;
            return new StorageService.StoredFile("storage://object/" + contentHash, contentHash, 1024, null, "video/mp4");
        }
    }
}
