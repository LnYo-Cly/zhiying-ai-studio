package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationFailureCategory;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationProviderException;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * W4c 配额归属:真实 miss 在落行/入队前冻结 {@code gen_freeze}+taskId;缓存命中、
 * 幂等重放、Composer 归属不产生资金行;失败/耗尽/消费前取消经幂等账本恰退一次,
 * 成功恰结一次。BYOK 常驻未就绪在入队前硬拒绝;就绪 user 域模型零成本但任务照常入队。
 */
class GenerationQuotaTest {

    private static final String MODEL = "agnes-video-2.5-flash";

    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private final InMemoryGenerationTaskRepository tasks = new InMemoryGenerationTaskRepository();
    private final FakeAccounts accounts = new FakeAccounts(100);
    private final FakeLedger ledger = new FakeLedger();
    private final RecordingQueue queue = new RecordingQueue();
    private final ScriptedAdapter adapter = new ScriptedAdapter();
    private final FakeAssetContent assetContent = new FakeAssetContent();
    private final FakeCredentials credentials = new FakeCredentials();
    private Map<String, Set<String>> routePlatforms = Map.of();
    private final RecordingFinalizer finalizer = new RecordingFinalizer();
    private final RecordingAgent agent = new RecordingAgent();
    private GenerationTerminalEffects effects;
    private GenerationTaskCaseImpl service;
    private GenerationBilling billing;

    @BeforeEach
    void setUp() {
        accounts.reset(100);
        routePlatforms = Map.of();
        credentials.configured = Set.of();
        credentials.enabled = Set.of();
        rebuildService();
    }

    private void rebuildService() {
        CreditCaseImpl credits = new CreditCaseImpl(accounts, ledger);
        billing = new GenerationBilling(credits, ledger, catalog(), credentials);
        effects = new GenerationTerminalEffects(finalizer, agent.proxy(), json);
        service = new GenerationTaskCaseImpl(tasks, json, featureFlags(), audit(), catalog(),
                () -> "user-1", queue, noopBus(), assetContent, billing, effects);
    }

    private GenerationTaskExecutor executor(int maxAttempts) {
        return executor(maxAttempts, noopBus());
    }

    private GenerationTaskExecutor executor(int maxAttempts, GenerationEventBus bus) {
        return new GenerationTaskExecutor(tasks, adapter, billing, effects, new FakeStorage(), null,
                json, bus, maxAttempts, 1, 1);
    }

    /** 余额不足：402 拒绝、无任务行、不入队（队列是 provider 的唯一入口）——任务从未存在。 */
    @Test
    void insufficientCreditRejectsBeforeRowAndEnqueue() {
        accounts.reset(0);

        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.create(request("shot_low"), null));

        assertEquals("INSUFFICIENT_CREDITS", problem.code());
        assertEquals(402, problem.status().value());
        assertTrue(tasks.listRecent(10).isEmpty(), "insufficient credit must not persist a task row");
        assertTrue(queue.enqueued.isEmpty(), "nothing may reach the queue (the only provider entry)");
        assertEquals(0, adapter.submitCalls + adapter.pollCalls);
        assertEquals(0, accounts.frozen);
        assertNull(ledger.findByRefPrefix("gen_freeze"), "no freeze row may be left behind");
    }

    /** 真实 miss：进入队列的那一刻冻结已经可观察（enqueued 回调里直接读账本）。 */
    @Test
    void realMissFreezesBeforeEnqueue() {
        AtomicBoolean frozenAtEnqueue = new AtomicBoolean(false);
        queue.onEnqueue = taskId -> frozenAtEnqueue.set(
                ledger.findByRef("freeze", "gen_freeze", taskId) != null);

        GenerationTaskResponseDTO created = service.create(request("shot_q"), null);

        assertEquals("queued", created.status());
        assertEquals(List.of(created.taskId()), queue.enqueued);
        assertTrue(frozenAtEnqueue.get(), "gen_freeze must exist at the moment the job is enqueued");
        assertEquals(1, ledger.countByRef("gen_freeze", created.taskId()));
        assertEquals(5, accounts.frozen);
    }

    /** 幂等重放（同请求同 key）命中既有行：不二次冻结、不二次入队。 */
    @Test
    void idempotentReplayDoesNotChargeTwice() {
        GenerationRequestDTO request = request("shot_same");
        GenerationTaskResponseDTO first = service.create(request, null);
        GenerationTaskResponseDTO replay = service.create(request, null);

        assertEquals(first.taskId(), replay.taskId());
        assertEquals(1, queue.enqueued.size());
        assertEquals(1, accounts.freezeCalls);
        assertEquals(1, ledger.countByRef("gen_freeze", first.taskId()));
    }

    /** 缓存命中：同语义请求直返既有产物，不产生新冻结、不入队、无搁浅预留。 */
    @Test
    void reuseHitStaysFree() {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO first = service.create(requestWithRef("shot_cache"), null);
        succeed(first.taskId(), "sha-a");

        GenerationTaskResponseDTO replay = service.create(requestWithRef("shot_cache", "idem-cache-2"), null);

        assertEquals(first.taskId(), replay.taskId());
        assertEquals("succeeded", replay.status());
        assertEquals(1, queue.enqueued.size(), "a reuse hit never reaches the queue");
        assertEquals(1, accounts.freezeCalls, "a reuse hit must not freeze again");
        assertEquals(1, ledger.countByRef("gen_freeze", first.taskId()));
    }

    /** Composer 归属：预留由 composer_freeze 持有，任务自身零资金行——不双冻。 */
    @Test
    void composerOwnedTaskSkipsGenerationFreeze() {
        GenerationCreation creation = service.createWithReuse(request("shot_cmp"), null,
                "user-1", GenerationChargeOwner.COMPOSER);

        GenerationTaskResponseDTO task = creation.task();
        assertEquals("queued", task.status());
        assertEquals(1, queue.enqueued.size(), "composer-owned misses still enqueue");
        assertEquals(0, accounts.freezeCalls, "no gen_freeze may be attempted for composer-owned tasks");
        assertNull(ledger.findByRef("freeze", "gen_freeze", task.taskId()));
        assertEquals(100, accounts.balance);
    }

    /** 终态失败退款恰一次；再推进（终态短路/重复触发）不重复退款。 */
    @Test
    void providerFailureRefundsExactlyOnce() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_fail"), null);
        adapter.submitFailure = new GenerationProviderException(GenerationFailureCategory.USER_INPUT,
                "generation_provider_request_rejected", false, "rejected", Map.of("status", 400), null);
        GenerationTaskExecutor executor = executor(5);

        GenerationTask failed = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);

        assertEquals(GenerationTaskStatus.FAILED, failed.status());
        assertEquals(1, ledger.countByRef("gen_refund", created.taskId()));
        assertEquals(1, accounts.refundCalls, "refund applies exactly once");
        assertEquals(0, accounts.frozen);
        assertEquals(100, accounts.balance);

        executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        assertEquals(1, accounts.refundCalls);
        assertEquals(1, ledger.countByRef("gen_refund", created.taskId()));
    }

    /** 重试耗尽：generation_retry_exhausted 终态 + 恰一次退款。 */
    @Test
    void retryExhaustionRefundsExactlyOnce() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_exhaust"), null);
        adapter.submitFailure = new GenerationProviderException(GenerationFailureCategory.ADAPTER,
                "generation_provider_rate_limited", true, "rate limited", Map.of("status", 429), null);
        GenerationTaskExecutor executor = executor(2);

        GenerationTask deferred = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        assertEquals(GenerationTaskStatus.QUEUED, deferred.status());
        tasks.save(copyWith(deferred, deferred.attemptCount(), Instant.now().minusSeconds(1)));
        GenerationTask exhausted = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);

        assertEquals(GenerationTaskStatus.FAILED, exhausted.status());
        assertEquals("generation_retry_exhausted", exhausted.error().code());
        assertEquals(1, ledger.countByRef("gen_refund", created.taskId()));
        assertEquals(1, accounts.refundCalls);
        assertEquals(0, accounts.frozen);
        assertEquals(100, accounts.balance);
    }

    /** 消费前取消：cancel 当场幂等退款，worker 永远不用触达这条队列消息。 */
    @Test
    void queuedCancelRefundsOnceWithoutWorkerDelivery() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_cancel"), null);

        service.cancel(created.taskId());

        assertEquals(GenerationTaskStatus.CANCELLED,
                tasks.findById(created.taskId()).orElseThrow().status());
        assertEquals(1, ledger.countByRef("gen_refund", created.taskId()),
                "the refund happens inside cancel, no worker involved");
        assertEquals(0, accounts.frozen);
        assertEquals(100, accounts.balance);

        // worker 若稍后读到终态行，幂等短路不重复退款；再次 cancel 同理。
        GenerationTaskExecutor executor = executor(5);
        executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        service.cancel(created.taskId());
        assertEquals(1, accounts.refundCalls);
        assertEquals(1, ledger.countByRef("gen_refund", created.taskId()));
    }

    /** 成功结算恰一次：冻结转扣除，余额只减一次。 */
    @Test
    void successSettlesExactlyOnce() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_ok"), null);
        GenerationTaskExecutor executor = executor(5);

        executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        GenerationTask succeeded = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);

        assertEquals(GenerationTaskStatus.SUCCEEDED, succeeded.status());
        assertEquals(1, ledger.countByRef("gen_settle", created.taskId()));
        assertEquals(0, ledger.countByRef("gen_refund", created.taskId()));
        assertEquals(1, accounts.settleCalls);
        assertEquals(0, accounts.frozen);
        assertEquals(95, accounts.balance);

        executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        assertEquals(1, accounts.settleCalls);
    }

    /** BYOK 常驻条目凭据未就绪：入队前硬拒绝（不静默回落平台计费）。 */
    @Test
    void byokResidentWithoutReadyCredentialRejectsBeforeEnqueue() {
        routePlatforms = Map.of(MODEL, Set.of("agnes"));
        credentials.configured = Set.of("agnes");
        credentials.enabled = Set.of();
        rebuildService();

        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.create(request("shot_byok"), null));

        assertEquals("MODEL_CREDENTIAL_REQUIRED", problem.code());
        assertTrue(tasks.listRecent(10).isEmpty());
        assertTrue(queue.enqueued.isEmpty());
        assertEquals(0, accounts.freezeCalls);
    }

    /** BYOK 就绪（凭据启用覆盖全部路由）：user 域模型零成本，任务照常入队执行。 */
    @Test
    void byokReadyModelRunsWithoutCharge() throws Exception {
        routePlatforms = Map.of(MODEL, Set.of("agnes"));
        credentials.configured = Set.of("agnes");
        credentials.enabled = Set.of("agnes");
        rebuildService();

        GenerationTaskResponseDTO created = service.create(request("shot_byok_free"), null);

        assertEquals("queued", created.status());
        assertEquals(1, queue.enqueued.size());
        assertEquals(0, accounts.freezeCalls, "a ready user-scoped model freezes nothing");
        assertEquals(0, accounts.frozen);

        GenerationTaskExecutor executor = executor(5);
        executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        GenerationTask succeeded = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        assertEquals(GenerationTaskStatus.SUCCEEDED, succeeded.status());
        assertEquals(0, ledger.countByRef("gen_settle", created.taskId()));
        assertEquals(0, ledger.countByRef("gen_refund", created.taskId()));
        assertEquals(100, accounts.balance);
    }

    /**
     * 取消/成功竞态——确定性插桩：save() 内 publish 先于 billing.settle，在成功快照
     * 发布的瞬间插入取消（即「worker 已存成功、结算未跑」的窗口）。首个终态是
     * SUCCEEDED：取消必须 no-op，不得退款，结算仍恰一次。
     */
    @Test
    void cancelAfterSuccessSaveDoesNotRefund() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_race_ok"), null);
        AtomicBoolean raced = new AtomicBoolean();
        GenerationEventBus raceBus = new GenerationEventBus() {
            public void publish(String taskId, String snapshotJson) {
                if (snapshotJson.contains("\"succeeded\"") && raced.compareAndSet(false, true)) {
                    service.cancelAsAdmin(taskId);
                }
            }
            public AutoCloseable subscribe(String taskId, Consumer<String> listener) {
                return () -> { };
            }
        };
        GenerationTaskExecutor executor = executor(5, raceBus);

        executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        GenerationTask terminal = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);

        assertTrue(raced.get(), "the cancel must land inside the save-before-settle window");
        assertEquals(GenerationTaskStatus.SUCCEEDED, terminal.status());
        assertEquals(1, ledger.countByRef("gen_settle", created.taskId()));
        assertEquals(0, ledger.countByRef("gen_refund", created.taskId()));
        assertEquals(0, accounts.refundCalls);
        assertEquals(95, accounts.balance);
    }

    /**
     * 取消先行（worker 轮询中途插入）：provider 回报失败写入被并发取消吸收——
     * 不制造 FAILED 通知，资金按实际 CANCELLED 退款恰一次，agent 收到真实
     * cancelled 快照而非伪造的失败结果。
     */
    @Test
    void failureSaveAbsorbedByCancellationNotifiesStoredCancelled() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_absorb_fail"), null);
        adapter.onPoll = task -> service.cancelAsAdmin(task.taskId());
        adapter.pollStatus = GenerationTaskStatus.FAILED;
        GenerationTaskExecutor executor = executor(5);

        executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        GenerationTask terminal = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);

        assertEquals(GenerationTaskStatus.CANCELLED, terminal.status());
        assertEquals(1, ledger.countByRef("gen_refund", created.taskId()));
        assertEquals(0, ledger.countByRef("gen_settle", created.taskId()));
        assertEquals(1, accounts.refundCalls);
        assertEquals(100, accounts.balance);
        assertFalse(agent.deliveries.isEmpty(), "agent wait must be woken with the stored row");
        assertEquals("cancelled", agent.deliveries.get(agent.deliveries.size() - 1).get("status"));
    }

    /** 同上但 provider 回报成功：成功写入同样被先行的取消吸收，退款恰一次。 */
    @Test
    void successSaveAbsorbedByCancellationNotifiesStoredCancelled() throws Exception {
        GenerationTaskResponseDTO created = service.create(request("shot_absorb_ok"), null);
        adapter.onPoll = task -> service.cancelAsAdmin(task.taskId());
        GenerationTaskExecutor executor = executor(5);

        executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        GenerationTask terminal = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);

        assertEquals(GenerationTaskStatus.CANCELLED, terminal.status());
        assertEquals(1, ledger.countByRef("gen_refund", created.taskId()));
        assertEquals(0, ledger.countByRef("gen_settle", created.taskId()));
        assertEquals(1, accounts.refundCalls);
        assertEquals("cancelled", agent.deliveries.get(agent.deliveries.size() - 1).get("status"));
    }

    /**
     * Composer 归属任务在 worker 消费前被取消：cancel 当场走 composer 收尾端口
     * （其内部幂等推进 + 退 composer_freeze），agent 同步唤醒——不等队列消息、
     * 不产生 gen_* 资金行（单一计费属主）。
     */
    @Test
    void queuedComposerCancelCompletesComposerPathImmediately() {
        GenerationTaskResponseDTO created = service.createWithReuse(
                requestWithComposerSubmission("shot_cmp_cancel", "sub_1"), null,
                "user-1", GenerationChargeOwner.COMPOSER).task();

        service.cancelAsAdmin(created.taskId());

        assertEquals(GenerationTaskStatus.CANCELLED,
                tasks.findById(created.taskId()).orElseThrow().status());
        assertEquals(1, finalizer.failures.size(), "composer finalizer must run inline at cancel");
        assertEquals("sub_1", finalizer.failures.get(0).submissionId());
        assertEquals("generation_cancelled", finalizer.failures.get(0).code());
        assertNull(ledger.findByRefPrefix("gen_"), "composer-owned tasks never gain gen_* rows");
        assertFalse(agent.deliveries.isEmpty());
        assertEquals("cancelled", agent.deliveries.get(0).get("status"));
    }

    /** 死信集合只认持久化 error.code=generation_retry_exhausted——与当次重试配置无关。 */
    @Test
    void deadLetterSetUsesPersistedExhaustionCodeOnly() throws Exception {
        GenerationTaskResponseDTO exhausted = deadLettered("shot_dl");

        adapter.submitFailure = new GenerationProviderException(GenerationFailureCategory.USER_INPUT,
                "generation_provider_request_rejected", false, "rejected", Map.of(), null);
        GenerationTaskResponseDTO rejected = service.create(request("shot_rej"), null);
        executor(5).advance(tasks.findById(rejected.taskId()).orElseThrow(), 30);
        assertEquals(GenerationTaskStatus.FAILED, tasks.findById(rejected.taskId()).orElseThrow().status());
        adapter.submitFailure = null;

        List<GenerationTaskResponseDTO> dead = service.listDeadLetters(10);
        assertEquals(1, dead.size());
        assertEquals(exhausted.taskId(), dead.get(0).taskId());
        assertEquals("generation_retry_exhausted", dead.get(0).error().code());
        assertEquals(2, dead.get(0).attemptCount());
        assertEquals("ADAPTER", dead.get(0).error().category());

        // 换一套重试上限的执行器后集合成员不变——成员来自持久化 error.code。
        executor(99);
        assertEquals(1, service.listDeadLetters(10).size());
        assertEquals(exhausted.taskId(), service.listDeadLetters(10).get(0).taskId());
    }

    /**
     * 显式重放：原死信行不可变（仍 FAILED+耗尽码+自身退款），新任务拿到新
     * taskId/幂等键并走完整 TASK 计费（真实 miss 冻结+入队）；同一死信重复重放
     * 命中 replay_<id> 幂等键——同一新任务、不二次冻结/入队；死信不因重放复活。
     */
    @Test
    void replayCreatesChargedFreshTaskAndLeavesDeadRowImmutable() throws Exception {
        GenerationTaskResponseDTO dead = deadLettered("shot_replay");

        GenerationCreation replay = service.replayAsAdmin(dead.taskId());
        GenerationTaskResponseDTO created = replay.task();

        assertNotEquals(dead.taskId(), created.taskId());
        assertFalse(replay.reused());
        assertEquals("queued", created.status());
        assertEquals(2, queue.enqueued.size(), "original + replayed job");
        assertEquals(1, ledger.countByRef("gen_freeze", created.taskId()));
        assertEquals(5, accounts.frozen, "a fresh TASK reservation on the same owner");

        GenerationTask original = tasks.findById(dead.taskId()).orElseThrow();
        assertEquals(GenerationTaskStatus.FAILED, original.status());
        assertEquals("generation_retry_exhausted", original.error().code());
        assertEquals(1, ledger.countByRef("gen_refund", dead.taskId()));
        assertEquals(1, service.listDeadLetters(10).size(), "replay never resurrects the dead row");

        GenerationCreation again = service.replayAsAdmin(dead.taskId());
        assertEquals(created.taskId(), again.task().taskId());
        assertEquals(2, queue.enqueued.size());
        assertEquals(1, ledger.countByRef("gen_freeze", created.taskId()));
    }

    /** 非死信（含未知 id）拒绝重放：404/409，不落新行不入队。 */
    /**
     * Replay drops stale composer linkage: the new TASK row carries neither
     * composerSubmissionId nor origin, the already-terminal composer submission
     * is never re-notified, and the new task takes a fresh TASK reservation.
     */
    @Test
    void replayStripsStaleComposerLinkageAndOrigin() throws Exception {
        GenerationTaskResponseDTO dead = deadLetteredComposer("shot_cmp_replay", "sub_terminal");
        int failuresBefore = finalizer.failures.size();

        GenerationCreation replay = service.replayAsAdmin(dead.taskId());

        assertFalse(replay.reused());
        GenerationTask created = tasks.findById(replay.task().taskId()).orElseThrow();
        JsonNode replayedPackage = json.readTree(created.requestPayloadJson()).path("referencePackage");
        assertTrue(replayedPackage.path("composerSubmissionId").isMissingNode(),
                "replayed TASK row must not carry the terminal composer submission id");
        assertTrue(replayedPackage.path("origin").isMissingNode(),
                "replayed TASK row must not carry the stale composer origin");
        assertEquals(1, ledger.countByRef("gen_freeze", created.taskId()),
                "replay is TASK-owned and takes a fresh reservation");
        assertEquals(failuresBefore, finalizer.failures.size(),
                "replay must not re-notify the already-terminal composer submission");
        assertTrue(finalizer.successes.isEmpty(),
                "replay must not complete the already-terminal composer submission");
    }

    /**
     * 混合形态（canonical references + 非空 looseReferences）重放：持久化的有序 references
     * （严格条目在前、loose 派生条目在后）必须原样保留一次。旧实现见 loose 非空即丢弃整段
     * references，重放只剩 loose 派生条目，严格条目丢失。
     */
    @Test
    void replayPreservesCanonicalOrderedReferencesWithLooseEntries() throws Exception {
        ObjectNode pkg = (ObjectNode) request("shot_mixed").referencePackage();
        pkg.putArray("references").addObject()
                .put("url", "https://cdn.example/strict-first.png")
                .put("assetId", "ast_strict")
                .put("refType", "first_frame");
        pkg.withArray("looseReferences").addObject()
                .put("id", "node-loose").put("assetId", "ast_loose")
                .put("type", "reference").put("uri", "https://cdn.example/loose-second.png");

        GenerationTaskResponseDTO dead = exhaust(service.create(new GenerationRequestDTO(
                "generation-request.v1", "project_quota", "idem-shot_mixed", MODEL, 1, pkg), null));
        GenerationTask original = tasks.findById(dead.taskId()).orElseThrow();
        assertEquals(2, json.readTree(original.requestPayloadJson())
                        .path("referencePackage").path("references").size(),
                "normalization keeps the strict entry and appends the loose-derived one");

        GenerationTask created = tasks.findById(service.replayAsAdmin(dead.taskId()).task().taskId())
                .orElseThrow();
        JsonNode references = json.readTree(created.requestPayloadJson())
                .path("referencePackage").path("references");
        assertEquals(2, references.size(), "one entry per reference form, no duplication, none dropped");
        assertEquals("https://cdn.example/strict-first.png", references.get(0).path("url").asText());
        assertEquals("ast_strict", references.get(0).path("assetId").asText());
        assertEquals("first_frame", references.get(0).path("refType").asText());
        assertEquals("https://cdn.example/loose-second.png", references.get(1).path("url").asText());
        assertEquals("ast_loose", references.get(1).path("assetId").asText());
        assertEquals("reference", references.get(1).path("refType").asText());

        GenerationTask untouched = tasks.findById(dead.taskId()).orElseThrow();
        assertEquals(GenerationTaskStatus.FAILED, untouched.status());
        assertEquals("generation_retry_exhausted", untouched.error().code());
        assertEquals(original.requestPayloadJson(), untouched.requestPayloadJson(),
                "the dead row stays byte-identical");
    }

    @Test
    void replayRejectsNonDeadLetteredAndUnknown() {
        ApiProblem missing = assertThrows(ApiProblem.class, () -> service.replayAsAdmin("gen_missing"));
        assertEquals(404, missing.status().value());

        GenerationTaskResponseDTO queued = service.create(request("shot_alive"), null);
        ApiProblem conflict = assertThrows(ApiProblem.class, () -> service.replayAsAdmin(queued.taskId()));
        assertEquals(409, conflict.status().value());
        assertEquals(1, queue.enqueued.size());
        assertEquals(1, accounts.freezeCalls);
    }

    /** 重放同 owner 有效复用命中：直返既有成功产物，零新冻结/入队，原行仍不可变。 */
    @Test
    void replayWithValidReuseHitStaysFree() throws Exception {
        assetContent.owned.put("ast_a", "sha-a");
        assetContent.available.add("sha-a");
        GenerationTaskResponseDTO dead = deadLetteredRef("shot_shared");

        GenerationTaskResponseDTO winner = service.create(
                requestWithRef("shot_shared", "idem_winner"), null);
        succeed(winner.taskId(), "sha-a");

        GenerationCreation replay = service.replayAsAdmin(dead.taskId());

        assertTrue(replay.reused(), "same-owner reusable output must serve the replay");
        assertEquals(winner.taskId(), replay.task().taskId());
        assertEquals(2, queue.enqueued.size(), "dead + winner; replay itself never enqueues");
        assertEquals(2, accounts.freezeCalls);
        assertEquals(GenerationTaskStatus.FAILED, tasks.findById(dead.taskId()).orElseThrow().status());
    }

    /** 额度不足的重放在入队/落行前失败：402，不留下 replay 行、不消耗队列。 */
    @Test
    void replayWithInsufficientCreditRefusesBeforeEnqueue() throws Exception {
        GenerationTaskResponseDTO dead = deadLettered("shot_rp_poor");
        accounts.reset(0);
        int enqueuedBefore = queue.enqueued.size();

        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.replayAsAdmin(dead.taskId()));

        assertEquals("INSUFFICIENT_CREDITS", problem.code());
        assertEquals(enqueuedBefore, queue.enqueued.size());
        assertTrue(tasks.findByIdempotency("project_quota", "replay_" + dead.taskId()).isEmpty());
    }

    // ---- helpers ----

    /** 造一条真实耗尽死信：可重试失败推满 maxAttempts=2，行终态 FAILED+耗尽码。 */
    private GenerationTaskResponseDTO deadLettered(String shotId) throws Exception {
        return exhaust(service.create(request(shotId), null));
    }

    /** 同 {@link #deadLettered}，请求带资产引用（产出可复用指纹）。 */
    private GenerationTaskResponseDTO deadLetteredRef(String shotId) throws Exception {
        return exhaust(service.create(requestWithRef(shotId), null));
    }

    private GenerationTaskResponseDTO deadLetteredComposer(String shotId, String submissionId) throws Exception {
        ObjectNode pkg = (ObjectNode) request(shotId).referencePackage();
        pkg.put("composerSubmissionId", submissionId);
        pkg.put("origin", "composer");
        return exhaust(service.create(new GenerationRequestDTO("generation-request.v1", "project_quota",
                "idem-" + shotId, MODEL, 1, pkg), null));
    }

    private GenerationTaskResponseDTO exhaust(GenerationTaskResponseDTO created) throws Exception {
        adapter.submitFailure = new GenerationProviderException(GenerationFailureCategory.ADAPTER,
                "generation_provider_rate_limited", true, "rate limited", Map.of(), null);
        GenerationTaskExecutor executor = executor(2);
        GenerationTask deferred = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        tasks.save(copyWith(deferred, deferred.attemptCount(), Instant.now().minusSeconds(1)));
        GenerationTask terminal = executor.advance(tasks.findById(created.taskId()).orElseThrow(), 30);
        adapter.submitFailure = null;
        assertEquals(GenerationTaskStatus.FAILED, terminal.status());
        assertEquals("generation_retry_exhausted", terminal.error().code());
        return created;
    }

    private GenerationRequestDTO request(String shotId) {
        return request(shotId, "idem-" + shotId, false);
    }

    private GenerationRequestDTO request(String shotId, String idem) {
        return request(shotId, idem, false);
    }

    private GenerationRequestDTO requestWithRef(String shotId) {
        return request(shotId, "idem-" + shotId, true);
    }

    private GenerationRequestDTO requestWithRef(String shotId, String idem) {
        return request(shotId, idem, true);
    }

    /** composer 归属任务的请求包：referencePackage 携带提交身份（桥按此回执）。 */
    private GenerationRequestDTO requestWithComposerSubmission(String shotId, String submissionId) {
        ObjectNode pkg = (ObjectNode) request(shotId).referencePackage();
        pkg.put("composerSubmissionId", submissionId);
        return new GenerationRequestDTO("generation-request.v1", "project_quota",
                "idem-" + shotId, MODEL, 1, pkg);
    }

    private GenerationRequestDTO request(String shotId, String idem, boolean withRef) {
        ObjectNode pkg = json.createObjectNode();
        ObjectNode shot = pkg.putObject("shot");
        shot.put("id", shotId);
        shot.put("prompt", "回头镜头");
        shot.put("targetSeconds", 5);
        pkg.putArray("characters");
        pkg.putObject("scene");
        if (withRef) {
            pkg.putArray("looseReferences").addObject()
                    .put("id", "node-1").put("assetId", "ast_a")
                    .put("type", "first_frame").put("uri", "https://cdn.example/a.png");
        } else {
            pkg.putArray("looseReferences");
        }
        pkg.putObject("continuity");
        pkg.putArray("missingReferenceIds");
        return new GenerationRequestDTO("generation-request.v1", "project_quota", idem, MODEL, 1, pkg);
    }

    private void succeed(String taskId, String contentHash) {
        GenerationTask task = tasks.findById(taskId).orElseThrow();
        List<GenerationCandidate> candidates = List.of(new GenerationCandidate("c0",
                GenerationTaskStatus.SUCCEEDED, "storage://object/" + contentHash, null, null,
                5000L, task.model(), Map.of(), contentHash));
        Instant now = Instant.now();
        tasks.save(new GenerationTask(task.taskId(), task.projectId(), task.shotId(), task.model(),
                task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(),
                task.reuseFingerprint(), task.requestPayloadJson(), task.ownerUserId(),
                GenerationTaskStatus.SUCCEEDED, "provider-task-1", candidates, null,
                task.createdAt(), now, now, task.attemptCount(), null));
    }

    private static GenerationTask copyWith(GenerationTask task, int attemptCount, Instant nextAttemptAt) {
        return new GenerationTask(task.taskId(), task.projectId(), task.shotId(), task.model(),
                task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(),
                task.reuseFingerprint(), task.requestPayloadJson(), task.ownerUserId(), task.status(),
                task.providerTaskId(), task.candidates(), task.error(), task.createdAt(),
                Instant.now(), task.completedAt(), attemptCount, nextAttemptAt);
    }

    private ModelCatalogRepository catalog() {
        Map<String, Object> row = new HashMap<>();
        row.put("id", MODEL);
        row.put("modality", "video");
        row.put("creditCost", 5);
        return new ModelCatalogRepository() {
            public List<Map<String, Object>> listEnabled(String modality) {
                return "video".equals(modality) ? List.of(row) : List.of();
            }
            public Map<String, Object> findById(String id) {
                return MODEL.equals(id) ? row : null;
            }
            public Map<String, Set<String>> enabledRoutePlatformCodes() {
                return routePlatforms;
            }
        };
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

    private static GenerationEventBus noopBus() {
        return new GenerationEventBus() {
            public void publish(String taskId, String snapshotJson) { }
            public AutoCloseable subscribe(String taskId, Consumer<String> listener) { return () -> { }; }
        };
    }

    private static IStudioAgentCase noAgentCase() {
        return (IStudioAgentCase) java.lang.reflect.Proxy.newProxyInstance(
                GenerationQuotaTest.class.getClassLoader(),
                new Class<?>[] { IStudioAgentCase.class },
                (proxy, method, args) -> switch (method.getName()) {
                    case "deliverAsyncOperationResult" -> false;
                    case "sweepStaleRuns" -> 0;
                    case "listPendingAsync" -> null;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    /** 记录 agent 终态交付载荷（taskId + 结果体——断言的是「实际落库行」对应的通知）。 */
    private static final class RecordingAgent {
        final List<String> taskIds = new ArrayList<>();
        final List<Map<String, Object>> deliveries = new ArrayList<>();
        @SuppressWarnings("unchecked")
        IStudioAgentCase proxy() {
            return (IStudioAgentCase) java.lang.reflect.Proxy.newProxyInstance(
                    RecordingAgent.class.getClassLoader(),
                    new Class<?>[] { IStudioAgentCase.class },
                    (p, method, args) -> switch (method.getName()) {
                        case "deliverAsyncOperationResult" -> {
                            taskIds.add((String) args[0]);
                            deliveries.add((Map<String, Object>) args[1]);
                            yield true;
                        }
                        case "sweepStaleRuns" -> 0;
                        case "listPendingAsync" -> null;
                        default -> throw new UnsupportedOperationException(method.getName());
                    });
        }
    }

    /** 记录 composer 提交收尾入参；端口内部幂等推进+退 composer_freeze。 */
    private static final class RecordingFinalizer implements ComposerSubmissionFinalizerPort {
        record Failure(String submissionId, String code, String message) { }
        final List<Failure> failures = new ArrayList<>();
        final List<String> successes = new ArrayList<>();
        public void onVideoTaskSucceeded(String submissionId, StorageService.StoredFile video) {
            successes.add(submissionId);
        }
        public void onVideoTaskFailed(String submissionId, String errorCode, String errorMessage) {
            failures.add(new Failure(submissionId, errorCode, errorMessage));
        }
    }

    /** 记账队列：enqueue 时可回调验证「冻结已可观察」。 */
    private static final class RecordingQueue implements GenerationJobQueue {
        final List<String> enqueued = new ArrayList<>();
        Consumer<String> onEnqueue;
        public void enqueue(String taskId) {
            if (onEnqueue != null) onEnqueue.accept(taskId);
            enqueued.add(taskId);
        }
        public String take(Duration timeout) { return null; }
        public boolean claim(String taskId, Duration ttl) { return true; }
    }

    /** 账本视图：真 map 支撑幂等断言。 */
    private static final class FakeLedger implements CreditLedgerRepository {
        private final List<LedgerEntryEntity> entries = new ArrayList<>();
        public int insert(LedgerEntryEntity entry) { entries.add(entry); return 1; }
        public List<LedgerEntryEntity> listByUser(String userId, int limit) { return List.of(); }
        public int countByRef(String refType, String refId) {
            return (int) entries.stream()
                    .filter(e -> refType.equals(e.getRefType()) && refId.equals(e.getRefId())).count();
        }
        public LedgerEntryEntity findByRef(String type, String refType, String refId) {
            return entries.stream()
                    .filter(e -> type.equals(e.getType()) && refType.equals(e.getRefType())
                            && refId.equals(e.getRefId()))
                    .findFirst().orElse(null);
        }
        /** 是否存在任一 refType 前缀的账本行（如 "gen_freeze*"）。 */
        LedgerEntryEntity findByRefPrefix(String refTypePrefix) {
            return entries.stream().filter(e -> e.getRefType() != null
                    && e.getRefType().startsWith(refTypePrefix)).findFirst().orElse(null);
        }
    }

    private static final class FakeAccounts implements CreditAccountRepository {
        int balance;
        int frozen;
        int freezeCalls;
        int settleCalls;
        int refundCalls;
        FakeAccounts(int balance) { this.balance = balance; }
        void reset(int balance) {
            this.balance = balance;
            this.frozen = 0;
            this.freezeCalls = 0;
            this.settleCalls = 0;
            this.refundCalls = 0;
        }
        public CreditAccountEntity findById(String userId) {
            CreditAccountEntity account = new CreditAccountEntity();
            account.setUserId(userId);
            account.setBalance(balance);
            account.setFrozen(frozen);
            return account;
        }
        public int upsert(String userId, int value, int held, Instant now) { balance = value; frozen = held; return 1; }
        public int freeze(String userId, int amount, Instant now) {
            freezeCalls++;
            if (balance < amount) return 0;
            balance -= amount;
            frozen += amount;
            return 1;
        }
        public int settle(String userId, int amount, Instant now) { settleCalls++; frozen -= amount; return 1; }
        public int refund(String userId, int amount, Instant now) { refundCalls++; frozen -= amount; balance += amount; return 1; }
        public int deduct(String userId, int amount, Instant now) { if (balance < amount) return 0; balance -= amount; return 1; }
        public int grant(String userId, int amount, Instant now) { balance += amount; return 1; }
        public List<CreditAccountEntity> listAll() { return List.of(findById("user-1")); }
    }

    /** BYOK 消费侧视图替身：直接给 configured/enabled 平台码集。 */
    private static final class FakeCredentials implements UserProviderCredentialRepository {
        Set<String> configured = Set.of();
        Set<String> enabled = Set.of();
        public List<UserProviderCredential> listByOwner(String ownerUserId) { return List.of(); }
        public Optional<UserProviderCredential> find(String ownerUserId, String platformCode) { return Optional.empty(); }
        public List<UserProviderCredential> listEnabledByOwner(String ownerUserId) { return List.of(); }
        public Set<String> enabledPlatformCodes(String ownerUserId) { return enabled; }
        public Set<String> configuredPlatformCodes(String ownerUserId) { return configured; }
        public UserProviderCredential save(UserProviderCredential credential) { return credential; }
        public boolean delete(String ownerUserId, String platformCode) { return false; }
    }

    private static final class ScriptedAdapter implements VideoGenerationAdapter {
        int submitCalls;
        int pollCalls;
        GenerationProviderException submitFailure;
        GenerationProviderException pollFailure;
        /** 轮询回调插桩：在 provider 读取前同步注入竞态动作（如并发取消）。 */
        Consumer<GenerationTask> onPoll;
        GenerationTaskStatus pollStatus = GenerationTaskStatus.SUCCEEDED;
        public String model() { return MODEL; }
        public boolean supports(String model) { return true; }
        public AdapterCapabilities capabilities() {
            return new AdapterCapabilities(true, true, true, true, true, 15, 4);
        }
        public SubmittedTask submit(GenerationTask task) {
            submitCalls++;
            if (submitFailure != null) throw submitFailure;
            return new SubmittedTask("prov-1");
        }
        public ProviderTaskStatus poll(GenerationTask task) {
            pollCalls++;
            if (onPoll != null) onPoll.accept(task);
            if (pollFailure != null) throw pollFailure;
            List<ProviderCandidate> candidates = pollStatus == GenerationTaskStatus.SUCCEEDED
                    ? List.of(new ProviderCandidate("c1", "https://cdn.example/v.mp4", null, null,
                            5000L, Map.of(), null))
                    : List.of();
            return new ProviderTaskStatus(pollStatus, task.providerTaskId(), candidates, null);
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

    /** 服务端内容身份替身：owned = assetId → 内容哈希；available = 仍可用的对象行哈希。 */
    private static final class FakeAssetContent implements AssetContentReader {
        final Map<String, String> owned = new HashMap<>();
        final Set<String> available = new java.util.HashSet<>();
        public StorageService.StoredContent read(String projectId, String assetId) {
            throw new UnsupportedOperationException();
        }
        public String presignGetUrl(String projectId, String assetId, Duration ttl) {
            return "https://pub.example/" + assetId + "?sig=1";
        }
        public String ownedContentHash(String projectId, String ownerUserId, String assetId, String assetFileId) {
            return assetId == null ? null : owned.get(assetId);
        }
        public StorageService.StoredFile availableStoredFile(String contentHash) {
            if (contentHash == null || !available.contains(contentHash)) return null;
            return new StorageService.StoredFile("storage://object/" + contentHash, contentHash, 1024,
                    null, "video/mp4");
        }
    }
}
