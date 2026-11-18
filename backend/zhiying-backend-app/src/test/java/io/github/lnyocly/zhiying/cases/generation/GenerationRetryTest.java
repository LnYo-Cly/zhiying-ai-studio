package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationFailureCategory;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationProviderException;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * W4c 有界持久重试:可重试的 poll 失败累计「尝试次数 + 下次可执行时刻」并落库,
 * rescan/重启/换配置都不能绕过上界;耗尽以 {@code generation_retry_exhausted} 终态
 * 保留原始归因;submit 结果未知只调用一次,绝不盲重放。
 */
class GenerationRetryTest {

    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private final InMemoryGenerationTaskRepository tasks = new InMemoryGenerationTaskRepository();
    private final RecordingLedger ledger = new RecordingLedger();
    private final CreditCaseImpl credits = new CreditCaseImpl(new FakeAccounts(), ledger);
    private final ScriptedAdapter adapter = new ScriptedAdapter();
    private final RecordingBus bus = new RecordingBus();
    private final FakeStorage storage = new FakeStorage();

    /** 可重试 poll 失败:次数与期限落库,期限前不再触达 provider,到期后成功并重置预算。 */
    @Test
    void transientPollFailurePersistsBoundThenSucceeds() throws Exception {
        GenerationTaskExecutor executor = executor(5, 3_600_000, 3_600_000);
        adapter.pollFailure = transientFailure("generation_provider_transient");
        GenerationTask task = seed(GenerationTaskStatus.SUBMITTED, "prov-1");

        GenerationTask afterFailure = executor.advance(task, 30);

        assertEquals(GenerationTaskStatus.SUBMITTED, afterFailure.status());
        assertEquals(1, afterFailure.attemptCount());
        assertNotNull(afterFailure.nextAttemptAt(), "backoff deadline must be persisted");
        assertTrue(afterFailure.nextAttemptAt().isAfter(Instant.now()));
        assertEquals(1, adapter.pollCalls.get(), "failed poll consumed exactly one provider call");

        // reload(模拟 rescan/重启读同一行):上界与期限都还在。
        GenerationTask reloaded = tasks.findById(task.taskId()).orElseThrow();
        assertEquals(1, reloaded.attemptCount());
        assertEquals(afterFailure.nextAttemptAt(), reloaded.nextAttemptAt());

        // 期限前:闸门挡住,不再消耗 provider 调用。
        executor.advance(reloaded, 30);
        assertEquals(1, adapter.pollCalls.get());

        // 期限过后(直接改写行上的期限,等价于时钟推进)成功,尝试预算清零。
        tasks.save(copyWith(reloaded, reloaded.attemptCount(), Instant.now().minusSeconds(1)));
        adapter.pollFailure = null;
        GenerationTask succeeded = executor.advance(tasks.findById(task.taskId()).orElseThrow(), 30);

        assertEquals(GenerationTaskStatus.SUCCEEDED, succeeded.status());
        assertEquals(0, succeeded.attemptCount());
        assertNull(succeeded.nextAttemptAt());
        assertEquals(2, adapter.pollCalls.get());
    }

    /** 连续可重试失败到达上限:终态耗尽原因 + 原始归因保留,历史不被当前配置重判。 */
    @Test
    void repeatedFailuresExhaustAtConfiguredLimitAndStayExhausted() throws Exception {
        GenerationTaskExecutor executor = executor(3, 1, 1);
        adapter.pollFailure = transientFailure("generation_provider_transient");
        GenerationTask task = seed(GenerationTaskStatus.SUBMITTED, "prov-1");
        ledger.entries.add(freezeEntry("user-1", task.taskId(), 7));

        GenerationTask state = executor.advance(task, 30);
        assertEquals(1, state.attemptCount());
        state = advanceAfterDeadline(executor, state);
        assertEquals(2, state.attemptCount());
        state = advanceAfterDeadline(executor, state);

        assertEquals(GenerationTaskStatus.FAILED, state.status());
        assertNotNull(state.error());
        assertEquals("generation_retry_exhausted", state.error().code());
        assertEquals(GenerationFailureCategory.PLATFORM, state.error().category());
        assertEquals(Map.of("status", 503, "exception", "AiServerErrorException"), state.error().providerContext());
        assertEquals(3, state.attemptCount(), "consumed attempts recorded durably");
        assertTrue(state.error().message().contains("generation_provider_transient"),
                "exhaustion must keep the underlying failure: " + state.error().message());
        assertTrue(ledger.entries.stream().anyMatch(entry -> "refund".equals(entry.getType())
                && task.taskId().equals(entry.getRefId())), "exhaustion must refund the reservation");

        // 换配置后的新执行器读到终态耗尽行:原样返回,不重判、不复活。
        GenerationTaskExecutor relaxed = executor(99, 1, 1);
        GenerationTask unchanged = relaxed.advance(tasks.findById(task.taskId()).orElseThrow(), 30);
        assertEquals(GenerationTaskStatus.FAILED, unchanged.status());
        assertEquals("generation_retry_exhausted", unchanged.error().code());
        assertEquals(3, unchanged.attemptCount());
    }

    /** B2：纯排队积压（QUEUED 且尚未首次提交）永远不判执行超时，照常提交。 */
    @Test
    void queuedBacklogIsNotExecutionTimeout() throws Exception {
        GenerationTaskExecutor executor = executor(5, 3_600_000, 3_600_000);
        Instant created = Instant.now().minus(Duration.ofMinutes(45));
        GenerationTask queued = new GenerationTask("gen_queued_backlog", "project_demo", "shot_queue",
                "agnes-video-2.5-flash", 1, "idem-queued", "fingerprint", null, "{}", "user-1",
                GenerationTaskStatus.QUEUED, null, List.of(), null,
                created, created, null, 0, null);
        tasks.save(queued);

        GenerationTask advanced = executor.advance(queued, 30);

        assertEquals(GenerationTaskStatus.SUBMITTED, advanced.status());
        assertNull(advanced.error(), "queued backlog must not become generation_timeout");
        assertEquals(1, adapter.submitCalls.get());
    }

    /** B2：执行窗口从最近一次状态推进（updatedAt）算起，RUNNING 超窗仍判 generation_timeout。 */
    @Test
    void runningTaskPastExecutionWindowStillTimesOut() throws Exception {
        GenerationTaskExecutor executor = executor(5, 3_600_000, 3_600_000);
        Instant created = Instant.now().minus(Duration.ofMinutes(60));
        GenerationTask running = new GenerationTask("gen_running_stale", "project_demo", "shot_running",
                "agnes-video-2.5-flash", 1, "idem-running", "fingerprint", null, "{}", "user-1",
                GenerationTaskStatus.RUNNING, "prov-1", List.of(), null,
                created, Instant.now().minus(Duration.ofMinutes(31)), null, 1, null);
        tasks.save(running);

        GenerationTask failed = executor.advance(running, 30);

        assertEquals(GenerationTaskStatus.FAILED, failed.status());
        assertNotNull(failed.error());
        assertEquals("generation_timeout", failed.error().code());
    }

    /** 不可重试的 4xx(请求被拒)立即终态,不占重试预算。 */
    @Test
    void permanentRejectionTerminatesImmediately() throws Exception {
        GenerationTaskExecutor executor = executor(5, 3_600_000, 3_600_000);
        adapter.pollFailure = new GenerationProviderException(GenerationFailureCategory.USER_INPUT,
                "generation_provider_request_rejected", false, "request was rejected",
                Map.of("status", 400, "exception", "AiClientException"), null);
        GenerationTask task = seed(GenerationTaskStatus.SUBMITTED, "prov-1");

        GenerationTask failed = executor.advance(task, 30);

        assertEquals(GenerationTaskStatus.FAILED, failed.status());
        assertEquals("generation_provider_request_rejected", failed.error().code());
        assertEquals(GenerationFailureCategory.USER_INPUT, failed.error().category());
        assertEquals(Map.of("status", 400, "exception", "AiClientException"), failed.error().providerContext());
        assertEquals(0, failed.attemptCount(), "permanent failures do not consume the retry budget");
        assertNull(failed.nextAttemptAt());

        executor.advance(failed, 30);
        assertEquals(1, adapter.pollCalls.get(), "terminal rejection is never polled again");
    }

    /** submit 结果未知:终态 provider_outcome_unknown,后续推进绝不重发 submit。 */
    @Test
    void unknownSubmitOutcomeIsNeverReplayed() throws Exception {
        GenerationTaskExecutor executor = executor(5, 1, 1);
        adapter.submitFailure = new GenerationProviderException(GenerationFailureCategory.PLATFORM,
                "provider_outcome_unknown", false, "submit outcome unknown",
                Map.of("exception", "AiTimeoutException"), null);
        GenerationTask task = seed(GenerationTaskStatus.QUEUED, null);

        GenerationTask failed = executor.advance(task, 30);

        assertEquals(GenerationTaskStatus.FAILED, failed.status());
        assertEquals("provider_outcome_unknown", failed.error().code());
        assertEquals(GenerationFailureCategory.PLATFORM, failed.error().category());
        assertEquals(1, adapter.submitCalls.get());

        executor.advance(failed, 30);
        executor.advance(failed, 30);
        assertEquals(1, adapter.submitCalls.get(), "unknown submit outcome must never be replayed");
        assertEquals(0, failed.attemptCount());
    }

    /** 被 provider 明确拒绝的 submit(429)可重试:先落期限,到期后重发一次并成功。 */
    @Test
    void rejectedSubmitMayRetryAfterBackoff() throws Exception {
        GenerationTaskExecutor executor = executor(5, 3_600_000, 3_600_000);
        adapter.submitFailure = new GenerationProviderException(GenerationFailureCategory.ADAPTER,
                "generation_provider_rate_limited", true, "rate limited",
                Map.of("status", 429), null);
        GenerationTask task = seed(GenerationTaskStatus.QUEUED, null);

        GenerationTask deferred = executor.advance(task, 30);

        assertEquals(GenerationTaskStatus.QUEUED, deferred.status());
        assertEquals(1, deferred.attemptCount());
        assertNotNull(deferred.nextAttemptAt());
        assertEquals(1, adapter.submitCalls.get());

        executor.advance(deferred, 30);
        assertEquals(1, adapter.submitCalls.get(), "submit is not replayed before the persisted deadline");

        adapter.submitFailure = null;
        tasks.save(copyWith(deferred, deferred.attemptCount(), Instant.now().minusSeconds(1)));
        GenerationTask submitted = executor.advance(tasks.findById(task.taskId()).orElseThrow(), 30);

        assertEquals(GenerationTaskStatus.SUBMITTED, submitted.status());
        assertEquals(2, adapter.submitCalls.get());
        assertEquals(0, submitted.attemptCount());
    }

    /** 兼容:本次之前写入 error_payload 的旧行没有归因字段,读回应为 null 而不是解析失败。 */
    @Test
    void legacyErrorPayloadReadsWithoutAttribution() throws Exception {
        io.github.lnyocly.zhiying.domain.generation.model.GenerationError legacy = json.readValue(
                "{\"code\":\"generation_timeout\",\"message\":\"task exceeded 30 minutes\",\"retryable\":false}",
                io.github.lnyocly.zhiying.domain.generation.model.GenerationError.class);

        assertEquals("generation_timeout", legacy.code());
        assertEquals(false, legacy.retryable());
        assertNull(legacy.category());
        assertNull(legacy.providerContext());
    }

    private GenerationTask advanceAfterDeadline(GenerationTaskExecutor executor, GenerationTask state) throws Exception {
        tasks.save(copyWith(state, state.attemptCount(), Instant.now().minusSeconds(1)));
        return executor.advance(tasks.findById(state.taskId()).orElseThrow(), 30);
    }

    private static GenerationProviderException transientFailure(String code) {
        return new GenerationProviderException(GenerationFailureCategory.PLATFORM, code, true,
                "transient read failure", Map.of("status", 503, "exception", "AiServerErrorException"), null);
    }

    private GenerationTask seed(GenerationTaskStatus status, String providerTaskId) {
        Instant now = Instant.now().minusSeconds(60);
        GenerationTask task = new GenerationTask("gen_retry_" + status.value() + "_" + providerTaskId,
                "project_demo", "shot_retry", "agnes-video-2.5-flash", 1, "idem-" + providerTaskId,
                "fingerprint", null, "{}", "user-1", status, providerTaskId, List.of(), null,
                now, now, null, 0, null);
        tasks.save(task);
        return task;
    }

    private static GenerationTask copyWith(GenerationTask task, int attemptCount, Instant nextAttemptAt) {
        return new GenerationTask(task.taskId(), task.projectId(), task.shotId(), task.model(),
                task.candidateCount(), task.idempotencyKey(), task.requestFingerprint(), task.reuseFingerprint(),
                task.requestPayloadJson(), task.ownerUserId(), task.status(), task.providerTaskId(),
                task.candidates(), task.error(), task.createdAt(), Instant.now(), task.completedAt(),
                attemptCount, nextAttemptAt);
    }

    private static LedgerEntryEntity freezeEntry(String userId, String taskId, int amount) {
        LedgerEntryEntity entry = new LedgerEntryEntity();
        entry.setId("led_freeze_" + taskId);
        entry.setUserId(userId);
        entry.setType("freeze");
        entry.setAmount(-amount);
        entry.setRefType("gen_freeze");
        entry.setRefId(taskId);
        entry.setCreatedAt(Instant.now());
        return entry;
    }

    private GenerationTaskExecutor executor(int maxAttempts, long baseBackoffMs, long maxBackoffMs) {
        return new GenerationTaskExecutor(tasks, adapter,
                new GenerationBilling(credits, ledger, null, null),
                new GenerationTerminalEffects(null, noAgentCase(), json), storage, null,
                json, bus, maxAttempts, baseBackoffMs, maxBackoffMs);
    }

    private static IStudioAgentCase noAgentCase() {
        return (IStudioAgentCase) java.lang.reflect.Proxy.newProxyInstance(
                GenerationRetryTest.class.getClassLoader(),
                new Class<?>[] { IStudioAgentCase.class },
                (proxy, method, args) -> switch (method.getName()) {
                    case "deliverAsyncOperationResult" -> false;
                    case "sweepStaleRuns" -> 0;
                    case "listPendingAsync" -> null;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private static final class ScriptedAdapter implements VideoGenerationAdapter {
        final AtomicInteger submitCalls = new AtomicInteger();
        final AtomicInteger pollCalls = new AtomicInteger();
        volatile GenerationProviderException submitFailure;
        volatile GenerationProviderException pollFailure;

        public String model() { return "agnes-video-2.5-flash"; }
        public boolean supports(String model) { return true; }
        public AdapterCapabilities capabilities() {
            return new AdapterCapabilities(true, true, true, true, true, 15, 4);
        }
        public SubmittedTask submit(GenerationTask task) {
            submitCalls.incrementAndGet();
            if (submitFailure != null) throw submitFailure;
            return new SubmittedTask("prov-1");
        }
        public ProviderTaskStatus poll(GenerationTask task) {
            pollCalls.incrementAndGet();
            if (pollFailure != null) throw pollFailure;
            return new ProviderTaskStatus(GenerationTaskStatus.SUCCEEDED, task.providerTaskId(),
                    List.of(new ProviderCandidate("c1", "https://cdn.example/v.mp4", null, null,
                            5000L, Map.of(), null)),
                    null);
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

    private static final class RecordingLedger implements CreditLedgerRepository {
        final List<LedgerEntryEntity> entries = new ArrayList<>();

        public int insert(LedgerEntryEntity entry) {
            entries.add(entry);
            return 1;
        }
        public List<LedgerEntryEntity> listByUser(String userId, int limit) { return List.of(); }
        public int countByRef(String refType, String refId) {
            return (int) entries.stream()
                    .filter(entry -> refType.equals(entry.getRefType()) && refId.equals(entry.getRefId()))
                    .count();
        }
        public LedgerEntryEntity findByRef(String type, String refType, String refId) {
            return entries.stream()
                    .filter(entry -> type.equals(entry.getType())
                            && refType.equals(entry.getRefType()) && refId.equals(entry.getRefId()))
                    .findFirst().orElse(null);
        }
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

    private static final class RecordingBus implements GenerationEventBus {
        final Map<String, List<String>> events = new LinkedHashMap<>();

        public void publish(String taskId, String snapshotJson) {
            events.computeIfAbsent(taskId, key -> new ArrayList<>()).add(snapshotJson);
        }
        public AutoCloseable subscribe(String taskId, java.util.function.Consumer<String> listener) {
            return () -> { };
        }
    }
}
