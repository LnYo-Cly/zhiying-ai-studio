package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerDraftRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerQuoteResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerReferenceRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.generation.GenerationBilling;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskExecutor;
import io.github.lnyocly.zhiying.cases.generation.GenerationTerminalEffects;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.SubscriptionEntity;
import io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerQuoteRepository;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerQuote;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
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
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Composer 视频模态桥接：submit 创建 generation 任务（不进 media.generate、不同步轮询）、
 * 任务终态经 {@link ComposerSubmissionFinalizer} 回调推进提交并结算/退款。
 */
class ComposerVideoBridgeTest {
    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private final FakeProjects projects = new FakeProjects();
    private final FakeQuotes quotes = new FakeQuotes();
    private final FakeSubmissions submissions = new FakeSubmissions();
    private final FakeAccounts accounts = new FakeAccounts(100);
    private final FakeLedger ledger = new FakeLedger();
    private final FakeAssets assets = new FakeAssets();
    private final FakeAssetFiles assetFiles = new FakeAssetFiles();
    private final FakeVideoAdapter videoAdapter = new FakeVideoAdapter();
    private final FakeStorage storage = new FakeStorage();
    private final FakeAssetContentReader assetContent = new FakeAssetContentReader();
    private InMemoryGenerationTaskRepository tasks;
    private GenerationTaskCaseImpl generationTasks;
    private ComposerGenerationCaseImpl service;

    @BeforeEach
    void setUp() {
        tasks = new InMemoryGenerationTaskRepository();
        generationTasks = new GenerationTaskCaseImpl(tasks, json, featureFlags(), audit(), catalog(),
                () -> "user-1", new NoopJobQueue(), new NoopEventBus(), assetContent,
                new GenerationBilling(new CreditCaseImpl(accounts, ledger), ledger, catalog(), null),
                new GenerationTerminalEffects(null, noAgentCase(), json));
        assetContent.owned.put("ast-ff", "sha-ff");
        assetContent.available.add("sha-video");
        service = composerCase(false);
    }

    private ComposerGenerationCaseImpl composerCase(boolean async) {
        CreditCaseImpl creditCase = new CreditCaseImpl(accounts, ledger);
        ComposerVideoTaskBridge bridge = new ComposerVideoTaskBridge(generationTasks, assetContent,
                new GeneratedAssetRegistrar(assets, assetFiles,
                        new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()), json);
        return new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, creditCase,
                new SubscriptionCaseImpl(new FakeSubscriptions()), catalog(), null, new FakeTextProvider(),
                null, bridge, json, 300, async);
    }

    private GenerationTaskExecutor executor(ComposerSubmissionFinalizerPort finalizer) {
        return new GenerationTaskExecutor(tasks, videoAdapter,
                new GenerationBilling(new CreditCaseImpl(accounts, ledger), ledger, catalog(), null),
                new GenerationTerminalEffects(finalizer, noAgentCase(), json), storage,
                new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()),
                json, new NoopEventBus(), 5, 2, 10);
    }

    /**
     * Agent wake stub: composer tasks own no ASYNC wait, so the terminal delivery
     * is a no-op returning false; the sweep is inert.
     */
    private static IStudioAgentCase noAgentCase() {
        return (IStudioAgentCase) java.lang.reflect.Proxy.newProxyInstance(
                ComposerVideoBridgeTest.class.getClassLoader(),
                new Class<?>[] { IStudioAgentCase.class },
                (proxy, method, args) -> switch (method.getName()) {
                    case "deliverAsyncOperationResult" -> false;
                    case "sweepStaleRuns" -> 0;
                    case "listPendingAsync" -> null;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private ComposerSubmissionFinalizer realFinalizer(ComposerGenerationCaseImpl composer) {
        return new ComposerSubmissionFinalizer(submissions,
                new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()), composer, json);
    }

    /** 同步 submit：创建 generation 任务、提交保持 running、租约内零 provider 调用。 */
    @Test
    void videoSubmitCreatesGenerationTaskAndStaysRunning() throws Exception {
        ComposerDraftRequestDTO draft = videoDraft("video-sync", true);

        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO submitted =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        assertEquals("running", submitted.status());
        assertNotNull(submitted.taskId());
        assertEquals(20, submitted.progress());
        assertEquals(50, submitted.reservedCredits());

        GenerationTask task = tasks.findById(submitted.taskId()).orElseThrow();
        assertEquals(GenerationTaskStatus.QUEUED, task.status());
        JsonNode pkg = json.readTree(task.requestPayloadJson()).path("referencePackage");
        assertEquals(submitted.submissionId(), pkg.path("composerSubmissionId").asText());
        assertEquals("一段航拍", pkg.path("shot").path("prompt").asText());
        assertEquals(5, pkg.path("shot").path("targetSeconds").asInt());
        assertEquals("16:9", pkg.path("shot").path("aspectRatio").asText());
        assertEquals(1, pkg.path("references").size());
        assertEquals("https://pub.example/ast-ff?sig=1", pkg.path("references").get(0).path("url").asText());
        assertEquals("first_frame", pkg.path("references").get(0).path("refType").asText());
        assertEquals("ast-ff", pkg.path("references").get(0).path("assetId").asText());

        assertEquals(0, videoAdapter.submitCalls);
        assertEquals(0, videoAdapter.pollCalls);
        assertEquals(50, accounts.balance);
        assertEquals(1, accounts.freezeCalls);
    }

    /**
     * W4b 复用命中：第二次提交同草稿（同 project+user 同内容）直接复用既有产物——
     * 不建新任务、不进队列、不调 provider；本次提交同步 succeeded，产物登记并链接到本提交，
     * 预留退还而非结算（无 provider 花费，不重复扣费）。
     */
    @Test
    void reuseHitCompletesSubmissionWithoutProviderAndRefundsReservation() {
        // 同步 submit 路径才会在同一次调用里走 processVideoSubmission（复用分支所在处）。
        service = composerCase(false);
        ComposerSubmissionFinalizer finalizer = realFinalizer(service);

        ComposerDraftRequestDTO firstDraft = videoDraft("video-cache-1", true);
        ComposerQuoteResponseDTO firstQuote = service.quote(firstDraft);
        ComposerSubmissionResponseDTO first =
                service.submit(new ComposerSubmissionRequestDTO(firstQuote.quoteId(), firstDraft));
        assertEquals("running", first.status());
        GenerationTaskExecutor executor = executor(finalizer);
        executor.advancePending(10, 30);
        executor.advancePending(10, 30);
        assertEquals("succeeded", service.get(first.submissionId()).status());
        int submitsAfterFirst = videoAdapter.submitCalls;

        ComposerDraftRequestDTO secondDraft = videoDraft("video-cache-2", true);
        ComposerQuoteResponseDTO secondQuote = service.quote(secondDraft);
        ComposerSubmissionResponseDTO second =
                service.submit(new ComposerSubmissionRequestDTO(secondQuote.quoteId(), secondDraft));

        assertEquals("succeeded", second.status());
        assertEquals(100, second.progress());
        assertEquals(1, second.result().assetIds().size());
        assertEquals(submitsAfterFirst, videoAdapter.submitCalls, "a reuse hit must not call the provider");
        assertEquals(1, tasks.listRecent(10).size(), "a reuse hit must not create a second generation task");
        assertEquals(2, assets.rows.size(), "the reused output is registered as this submission's asset");
        assertEquals(50, accounts.balance, "only the first generation is charged; the hit releases its reservation");
        assertEquals(0, accounts.frozen);
        assertEquals(1, ledger.countByRef("composer_refund", second.submissionId()));
        assertEquals(0, ledger.countByRef("composer_settle", second.submissionId()));
    }

    /** 用户显式画质（parameters.video.quality）→ shot.resolution；缺省不带该键。 */
    @Test
    void videoDraftCarriesQualityIntoShotResolution() throws Exception {
        ComposerDraftRequestDTO draft = new ComposerDraftRequestDTO("1", "project-1", "node-1",
                "video", "video", "generate", "一段航拍", null, List.of(), "video-model",
                Map.of("video", Map.of("durationSeconds", 5, "ratio", "16:9", "quality", "720p")),
                "video-quality");

        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO submitted =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        JsonNode shot = json.readTree(tasks.findById(submitted.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("shot");
        assertEquals("720p", shot.path("resolution").asText());
    }

    /** worker tick 后：running+taskId 行不被 reclaim/重派，attemptCount 不涨，仍无 provider 轮询。 */
    @Test
    void workerDoesNotReclaimOrRepollBridgedVideoSubmission() {
        service = composerCase(true);
        ComposerDraftRequestDTO draft = videoDraft("video-async", false);
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO queued =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));
        assertEquals("queued", queued.status());

        ComposerSubmissionWorker worker = new ComposerSubmissionWorker(submissions, service);
        worker.tick();
        ComposerSubmission bridged = submissions.values.get(queued.submissionId());
        assertEquals("running", bridged.status());
        assertEquals(1, bridged.attemptCount());
        assertNotNull(bridged.taskId());

        // 租约到期后（120s）再次 tick：不得重派、不得二次建任务、不得轮询视频
        submissions.expireLease(bridged.submissionId());
        worker.tick();
        worker.tick();

        ComposerSubmission after = submissions.values.get(queued.submissionId());
        assertEquals("running", after.status());
        assertEquals(1, after.attemptCount());
        assertEquals(bridged.taskId(), after.taskId());
        assertEquals(1, tasks.listRecent(10).size());
        assertEquals(0, videoAdapter.submitCalls);
        assertEquals(0, videoAdapter.pollCalls);
        assertEquals(50, accounts.balance);
        assertEquals(0, ledger.countByRef("composer_refund", queued.submissionId()));
    }

    /** 全链路成功：executor 提交+轮询 → 转存 → 注册资产 → 提交 succeeded + 结算。 */
    @Test
    void executorSuccessFinalizesSubmissionWithAssetIds() {
        service = composerCase(true);
        ComposerSubmissionFinalizer finalizer = realFinalizer(service);
        ComposerDraftRequestDTO draft = videoDraft("video-ok", false);
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO queued =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        new ComposerSubmissionWorker(submissions, service).tick();
        GenerationTaskExecutor executor = executor(finalizer);
        executor.advancePending(10, 30); // QUEUED -> SUBMITTED
        executor.advancePending(10, 30); // poll SUCCEEDED -> store -> finalizer

        ComposerSubmissionResponseDTO done = service.get(queued.submissionId());
        assertEquals("succeeded", done.status());
        assertEquals(100, done.progress());
        assertEquals(1, done.result().assetIds().size());
        assertEquals(1, assets.rows.size());
        assertEquals("project-1", assets.rows.get(0).getProjectId());
        assertEquals("user-1", assets.rows.get(0).getOwnerUserId());
        assertEquals(1, assetFiles.rows.size());
        assertEquals(50, accounts.balance);
        assertEquals(0, accounts.frozen);
        assertEquals(1, ledger.countByRef("composer_settle", queued.submissionId()));
        assertEquals(0, ledger.countByRef("composer_refund", queued.submissionId()));
    }

    /** 任务失败：finalizer 推 failed 并退款。 */
    @Test
    void executorFailureFinalizesSubmissionAndRefunds() {
        service = composerCase(true);
        ComposerSubmissionFinalizer finalizer = realFinalizer(service);
        videoAdapter.pollStatus = GenerationTaskStatus.FAILED;
        videoAdapter.failureMessage = "provider exploded";
        ComposerDraftRequestDTO draft = videoDraft("video-fail", false);
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO queued =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        new ComposerSubmissionWorker(submissions, service).tick();
        GenerationTaskExecutor executor = executor(finalizer);
        executor.advancePending(10, 30);
        executor.advancePending(10, 30);

        ComposerSubmissionResponseDTO failed = service.get(queued.submissionId());
        assertEquals("failed", failed.status());
        assertEquals("generation_provider_error", failed.error().code());
        assertEquals(100, accounts.balance);
        assertEquals(0, accounts.frozen);
        assertEquals(1, ledger.countByRef("composer_refund", queued.submissionId()));
    }

    /** 任务成功但转存失败：按失败退款（fail-closed），不泄漏 provider URL。 */
    @Test
    void storageFailureOnSuccessFailsSubmissionAndRefunds() {
        service = composerCase(true);
        ComposerSubmissionFinalizer finalizer = realFinalizer(service);
        storage.failStore = true;
        ComposerDraftRequestDTO draft = videoDraft("video-store-fail", false);
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO queued =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        new ComposerSubmissionWorker(submissions, service).tick();
        GenerationTaskExecutor executor = executor(finalizer);
        executor.advancePending(10, 30);
        executor.advancePending(10, 30);

        ComposerSubmissionResponseDTO failed = service.get(queued.submissionId());
        assertEquals("failed", failed.status());
        assertEquals("video_storage_failed", failed.error().code());
        assertEquals(100, accounts.balance);
        assertEquals(1, ledger.countByRef("composer_refund", queued.submissionId()));
    }

    /**
     * 队列中取消（worker 从未消费）：取消入口当场走真实 composer 收尾端口——
     * 提交 failed + composer_freeze 幂等退款恰一次，任务行无 gen_* 资金行；
     * 事后 worker 扫到终态行只幂等短路，不重复退款。
     */
    @Test
    void queuedComposerTaskCancelFinalizesSubmissionWithoutWorker() {
        service = composerCase(true);
        ComposerSubmissionFinalizer finalizer = realFinalizer(service);
        // 取消入口的终态副作用要接真实 composer 收尾：同仓库重建 generation case。
        generationTasks = new GenerationTaskCaseImpl(tasks, json, featureFlags(), audit(), catalog(),
                () -> "user-1", new NoopJobQueue(), new NoopEventBus(), assetContent,
                new GenerationBilling(new CreditCaseImpl(accounts, ledger), ledger, catalog(), null),
                new GenerationTerminalEffects(finalizer, noAgentCase(), json));
        ComposerDraftRequestDTO draft = videoDraft("video-cancel", false);
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO queued =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));
        assertEquals("queued", queued.status());

        new ComposerSubmissionWorker(submissions, service).tick(); // 桥建 generation 任务
        String taskId = submissions.values.get(queued.submissionId()).taskId();
        assertEquals(GenerationTaskStatus.QUEUED, tasks.findById(taskId).orElseThrow().status());
        assertEquals(0, videoAdapter.submitCalls + videoAdapter.pollCalls, "worker never consumed it");

        generationTasks.cancelAsAdmin(taskId);

        assertEquals(GenerationTaskStatus.CANCELLED, tasks.findById(taskId).orElseThrow().status());
        ComposerSubmissionResponseDTO failed = service.get(queued.submissionId());
        assertEquals("failed", failed.status());
        assertEquals("generation_cancelled", failed.error().code());
        assertEquals(100, accounts.balance);
        assertEquals(0, accounts.frozen);
        assertEquals(1, ledger.countByRef("composer_refund", queued.submissionId()));
        assertEquals(0, ledger.countByRef("gen_freeze", taskId), "composer tasks never gain gen_* rows");
        assertEquals(0, ledger.countByRef("gen_refund", taskId));

        executor(finalizer).advancePending(10, 30);
        assertEquals(1, ledger.countByRef("composer_refund", queued.submissionId()));
    }

    /** 非桥接任务（无 composerSubmissionId）终态不触碰 composer 提交。 */
    @Test
    void nonComposerTaskTerminalDoesNotInvokeFinalizer() {
        RecordingFinalizer recorder = new RecordingFinalizer();
        GenerationTaskExecutor executor = executor(recorder);
        // agent 入口建一条非 composer 任务（payload 无 composerSubmissionId）
        generationTasks.createFromAgentIntent("project-1", null, "p", null, "plain-1");
        List<GenerationTask> pending = tasks.findPending(10);
        assertEquals(1, pending.size());

        executor.advancePending(10, 30);
        executor.advancePending(10, 30);

        assertEquals(0, recorder.succeededCalls + recorder.failedCalls);
        assertEquals(GenerationTaskStatus.SUCCEEDED, tasks.findById(pending.get(0).taskId()).orElseThrow().status());
    }

    /** Agent 任务终态：产物登记为项目资产并归 Agent 域（tags/metadata.source），不混进个人资产。 */
    @Test
    void agentTaskRegistersAgentScopedAsset() {
        RecordingFinalizer recorder = new RecordingFinalizer();
        GenerationTaskExecutor executor = executor(recorder);
        generationTasks.createFromAgentIntent("project-1", null, "一只猫在窗台", null, "ses_1:w1");

        executor.advancePending(10, 30);
        executor.advancePending(10, 30);

        assertEquals(1, assets.rows.size());
        AssetEntity asset = assets.rows.get(0);
        assertEquals("video", asset.getType());
        assertEquals("project-1", asset.getProjectId());
        assertEquals("user-1", asset.getOwnerUserId());
        assertEquals("一只猫在窗台", asset.getName());
        assertTrue(asset.getTags().contains("agent"), "agent asset tags: " + asset.getTags());
        assertTrue(asset.getMetadata().contains("agent_generation"),
                "agent asset metadata: " + asset.getMetadata());
        assertEquals("storage://project-1/video/v.mp4", asset.getStorageUri());
        assertEquals(1, assetFiles.rows.size());
    }

    private ComposerDraftRequestDTO videoDraft(String requestId, boolean withFirstFrame) {
        List<ComposerReferenceRequestDTO> references = withFirstFrame
                ? List.of(new ComposerReferenceRequestDTO(
                        "ref-ff", "image-node-1", "image", "edge-1", "first-frame", 1, "ast-ff"))
                : List.of();
        return new ComposerDraftRequestDTO("1", "project-1", "node-1", "video", "video", "generate",
                "一段航拍", null, references, "video-model",
                Map.of("video", Map.of("durationSeconds", 5, "ratio", "16:9")), requestId);
    }

    /** 视频模型无 composerCapabilities → 走默认 video 能力（含 first-frame 槽位）。 */
    private static ModelCatalogRepository catalog() {
        return new ModelCatalogRepository() {
            private final Map<String, Object> videoRow = row("video-model");
            private final Map<String, Object> agnesRow = row("agnes-video-2.5-flash");
            @Override
            public List<Map<String, Object>> listEnabled(String modality) {
                return "video".equals(modality) ? List.of(videoRow, agnesRow) : List.of();
            }
            @Override
            public Map<String, Object> findById(String id) {
                if ("video-model".equals(id)) return videoRow;
                if ("agnes-video-2.5-flash".equals(id)) return agnesRow;
                return null;
            }
            private static Map<String, Object> row(String id) {
                Map<String, Object> row = new HashMap<>();
                row.put("id", id); row.put("modality", "video"); row.put("providerId", "agnes");
                row.put("protocol", "provider_native"); row.put("displayName", id);
                row.put("enabled", true); row.put("supportsVision", false); row.put("supportsTools", false);
                row.put("creditCost", 50); row.put("minModelTier", "free");
                return row;
            }
        };
    }

    private static FeatureFlagCaseImpl featureFlags() {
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

    private static AuditLogCaseImpl audit() {
        AuditLogRepository repo = new AuditLogRepository() {
            @Override
            public void insert(AuditLogEntity log) { }
            @Override
            public List<AuditLogEntity> list(String q, String actionPrefix, Instant from, Instant to, int limit, int offset) { return List.of(); }
            @Override
            public long count(String q, String actionPrefix, Instant from, Instant to) { return 0; }
        };
        return new AuditLogCaseImpl(repo, new ObjectMapper(), new SimpleMeterRegistry(), () -> null);
    }

    private static final class RecordingFinalizer implements ComposerSubmissionFinalizerPort {
        int succeededCalls;
        int failedCalls;
        public void onVideoTaskSucceeded(String submissionId, StorageService.StoredFile video) { succeededCalls++; }
        public void onVideoTaskFailed(String submissionId, String errorCode, String errorMessage) { failedCalls++; }
    }

    private static final class FakeVideoAdapter implements VideoGenerationAdapter {
        int submitCalls;
        int pollCalls;
        GenerationTaskStatus pollStatus = GenerationTaskStatus.SUCCEEDED;
        String failureMessage;
        public String model() { return "video-model"; }
        public boolean supports(String model) { return true; }
        public AdapterCapabilities capabilities() { return new AdapterCapabilities(true, true, true, true, true, 15, 4); }
        public SubmittedTask submit(GenerationTask task) { submitCalls++; return new SubmittedTask("prov-1"); }
        public ProviderTaskStatus poll(GenerationTask task) {
            pollCalls++;
            if (pollStatus == GenerationTaskStatus.SUCCEEDED) {
                return new ProviderTaskStatus(GenerationTaskStatus.SUCCEEDED, task.providerTaskId(),
                        List.of(new ProviderCandidate("c1", "https://cdn.example/v.mp4", null, null, 5000L, Map.of(), null)),
                        null);
            }
            return new ProviderTaskStatus(pollStatus, task.providerTaskId(), List.of(),
                    new GenerationError("generation_provider_error", failureMessage, false));
        }
        public NormalizedCandidate normalizeCandidate(ProviderCandidate candidate) {
            return new NormalizedCandidate(candidate.candidateId(), candidate.videoUri(), null, null, null, Map.of());
        }
    }

    /** 编排面 fake：worker 队列不出现在本测试的断言面。 */
    private static final class NoopJobQueue implements io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue {
        public void enqueue(String taskId) { }
        public String take(java.time.Duration timeout) { return null; }
        public boolean claim(String taskId, java.time.Duration ttl) { return true; }
    }

    private static final class NoopEventBus implements io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus {
        public void publish(String taskId, String snapshotJson) { }
        public AutoCloseable subscribe(String taskId, java.util.function.Consumer<String> listener) { return () -> { }; }
    }

    private static final class FakeStorage implements StorageService {

        /** 测试替身:默认视为对象存在,保持既有去重行为;需要模拟缺失时覆写本方法。 */
        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        boolean failStore;
        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            throw new UnsupportedOperationException();
        }
        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) throws Exception {
            if (failStore) throw new IllegalStateException("storage down");
            return new StoredFile("storage://" + projectId + "/video/v.mp4", "sha-video", 2048, "v.mp4", "video/mp4");
        }
        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }
        public StoredContent read(String storageUri) { throw new UnsupportedOperationException(); }
        public void delete(String storageUri) { }
    }

    /** 服务端内容身份替身：owned = assetId → 内容哈希；available = 仍可用的对象行哈希。 */
    private static final class FakeAssetContentReader implements AssetContentReader {
        private final Map<String, String> owned = new HashMap<>();
        private final Set<String> available = new HashSet<>();

        public StorageService.StoredContent read(String projectId, String assetId) {
            return new StorageService.StoredContent(new byte[]{1}, "image/png");
        }
        @Override
        public String presignGetUrl(String projectId, String assetId, java.time.Duration ttl) {
            return "https://pub.example/" + assetId + "?sig=1";
        }
        @Override
        public String ownedContentHash(String projectId, String ownerUserId, String assetId, String assetFileId) {
            return assetId == null ? null : owned.get(assetId);
        }
        @Override
        public StorageService.StoredFile availableStoredFile(String contentHash) {
            if (contentHash == null || !available.contains(contentHash)) return null;
            return new StorageService.StoredFile("storage://object/" + contentHash, contentHash, 2048, "v.mp4", "video/mp4");
        }
    }

    private static final class FakeTextProvider implements TextGenerationPort {
        public boolean isConfigured() { return true; }
        public boolean isConfigured(String modelId, String operation) { return true; }
        public String defaultModelId() { return "gpt-5.6-sol"; }
        public ChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history) {
            return new ChatResult("# ok", "specai", modelId, "openai_chat_completions", 1, 1, true);
        }
    }

    private static final class FakeProjects implements ProjectRepository {
        private final ProjectEntity project;
        private FakeProjects() {
            project = new ProjectEntity();
            project.setId("project-1");
            project.setOwnerUserId("user-1");
            project.setStatus("active");
        }
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(project); }
        public ProjectEntity findOwned(String id, String ownerUserId) {
            return project.getId().equals(id) && project.getOwnerUserId().equals(ownerUserId) ? project : null;
        }
        public String findRole(String projectId, String userId) {
            return findOwned(projectId, userId) != null ? ROLE_OWNER : null;
        }
        public int insert(ProjectEntity value) { return 1; }
        public int updateOwned(ProjectEntity value) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
    }

    private static final class FakeAccounts implements CreditAccountRepository {
        private int balance;
        private int frozen;
        private int freezeCalls;
        private FakeAccounts(int balance) { this.balance = balance; }
        public CreditAccountEntity findById(String userId) {
            CreditAccountEntity account = new CreditAccountEntity(); account.setUserId(userId);
            account.setBalance(balance); account.setFrozen(frozen); return account;
        }
        public int upsert(String userId, int value, int held, Instant now) { balance = value; frozen = held; return 1; }
        public int freeze(String userId, int amount, Instant now) {
            freezeCalls++; if (balance < amount) return 0; balance -= amount; frozen += amount; return 1;
        }
        public int settle(String userId, int amount, Instant now) { frozen -= amount; return 1; }
        public int refund(String userId, int amount, Instant now) { frozen -= amount; balance += amount; return 1; }
        public int deduct(String userId, int amount, Instant now) { if (balance < amount) return 0; balance -= amount; return 1; }
        public int grant(String userId, int amount, Instant now) { balance += amount; return 1; }
        public List<CreditAccountEntity> listAll() { return List.of(findById("user-1")); }
    }

    private static final class FakeLedger implements CreditLedgerRepository {
        private final Map<String, String> refs = new HashMap<>();
        private final Map<String, LedgerEntryEntity> values = new HashMap<>();
        public int insert(LedgerEntryEntity entry) {
            String key = entry.getRefType() + ":" + entry.getRefId();
            refs.put(key, entry.getId());
            values.put(entry.getType() + ":" + key, entry);
            return 1;
        }
        public List<LedgerEntryEntity> listByUser(String userId, int limit) { return List.of(); }
        public int countByRef(String refType, String refId) { return refs.containsKey(refType + ":" + refId) ? 1 : 0; }
        public LedgerEntryEntity findByRef(String type, String refType, String refId) {
            return values.get(type + ":" + refType + ":" + refId);
        }
    }

    private static final class FakeSubscriptions implements SubscriptionRepository {
        private final PlanEntity free = new PlanEntity();
        private FakeSubscriptions() { free.setId("free"); free.setModelTier("free"); free.setEnabled(true); }
        public List<PlanEntity> listEnabledPlans() { return List.of(free); }
        public List<PlanEntity> listAllPlans() { return List.of(free); }
        public PlanEntity findPlanById(String id) { return free; }
        public int upsertPlan(String id, String name, int price, int monthly, String tier, int concurrent, boolean enabled, int order, Map<String, Boolean> entitlements, Instant now) { return 1; }
        public SubscriptionEntity findUserSubscription(String userId) { return null; }
        public int upsertSubscription(String userId, String planId, Instant expiresAt, Instant now) { return 1; }
    }

    private static final class FakeQuotes implements ComposerQuoteRepository {
        private final Map<String, ComposerQuote> values = new HashMap<>();
        public Optional<ComposerQuote> findById(String id, String userId) {
            return Optional.ofNullable(values.get(id)).filter(q -> q.userId().equals(userId));
        }
        public Optional<ComposerQuote> findByClientRequestId(String userId, String requestId) {
            return values.values().stream().filter(q -> q.userId().equals(userId) && q.clientRequestId().equals(requestId)).findFirst();
        }
        public boolean insertIfAbsent(ComposerQuote value) {
            if (values.values().stream().anyMatch(q -> q.userId().equals(value.userId()) && q.clientRequestId().equals(value.clientRequestId()))) return false;
            values.put(value.quoteId(), value); return true;
        }
        public void update(ComposerQuote value) { values.put(value.quoteId(), value); }
    }

    private static final class FakeSubmissions implements ComposerSubmissionRepository {
        private final Map<String, ComposerSubmission> values = new java.util.concurrent.ConcurrentHashMap<>();
        public Optional<ComposerSubmission> findById(String id, String userId) {
            return Optional.ofNullable(values.get(id)).filter(s -> s.userId().equals(userId));
        }
        public Optional<ComposerSubmission> findByIdForWorker(String id) { return Optional.ofNullable(values.get(id)); }
        public Optional<ComposerSubmission> findByClientRequestId(String userId, String requestId) {
            return values.values().stream().filter(s -> s.userId().equals(userId) && s.clientRequestId().equals(requestId)).findFirst();
        }
        public boolean insertIfAbsent(ComposerSubmission value) {
            if (values.values().stream().anyMatch(s -> s.userId().equals(value.userId()) && s.clientRequestId().equals(value.clientRequestId()))) return false;
            values.put(value.submissionId(), value); return true;
        }
        public int update(ComposerSubmission value) { values.put(value.submissionId(), value); return 1; }
        public int updateTerminalIfActive(ComposerSubmission value) {
            ComposerSubmission current = values.get(value.submissionId());
            if (current == null || !("queued".equals(current.status()) || "running".equals(current.status()))) return 0;
            values.put(value.submissionId(), value);
            return 1;
        }
        public int updateClaimedTerminal(ComposerSubmission value, int expectedAttemptCount) {
            ComposerSubmission current = values.get(value.submissionId());
            if (current == null || !"running".equals(current.status()) || current.attemptCount() != expectedAttemptCount) return 0;
            values.put(value.submissionId(), value);
            return 1;
        }
        public List<ComposerSubmission> findRunnable(Instant now, int limit) {
            return values.values().stream()
                    .filter(value -> "queued".equals(value.status())
                            || ("running".equals(value.status()) && value.taskId() == null))
                    .limit(Math.max(1, limit))
                    .toList();
        }
        public Optional<ComposerSubmission> claim(String id, String leaseOwner, Instant leaseUntil, Instant now) {
            ComposerSubmission value = values.get(id);
            if (value == null || ("running".equals(value.status()) && value.taskId() != null)) {
                return Optional.empty();
            }
            ComposerSubmission running = new ComposerSubmission(value.submissionId(), value.userId(),
                    value.clientRequestId(), value.quoteId(), value.draftFingerprint(), value.draftJson(),
                    "running", value.modality(), value.taskId(), value.reservedCredits(), value.progress(),
                    value.attemptCount() + 1, value.resultJson(), value.errorCode(), value.errorMessage(),
                    value.createdAt(), now);
            values.put(id, running);
            return Optional.of(running);
        }
        public int reclaimExpired(Instant now) { return 0; }

        /** 把行改成“running 且租约已过期”，模拟 120s 租约到期。 */
        void expireLease(String id) {
            ComposerSubmission value = values.get(id);
            values.put(id, new ComposerSubmission(value.submissionId(), value.userId(), value.clientRequestId(),
                    value.quoteId(), value.draftFingerprint(), value.draftJson(), value.status(), value.modality(),
                    value.taskId(), value.reservedCredits(), value.progress(), value.attemptCount(),
                    value.resultJson(), value.errorCode(), value.errorMessage(),
                    value.createdAt(), Instant.now().minusSeconds(300)));
        }
    }

    private static final class FakeAssets implements AssetRepository {
        private final List<AssetEntity> rows = new ArrayList<>();
        public List<AssetEntity> listByProject(String projectId, String ownerUserId) { return rows; }
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) { return null; }
        public AssetEntity findByProject(String projectId, String assetId) {
            return rows.stream().filter(row -> assetId.equals(row.getId())).findFirst().orElse(null);
        }
        public int insert(AssetEntity asset) { rows.add(asset); return 1; }
        public int updateOwned(AssetEntity asset) { return 1; }
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                   Instant deletedAt, Instant updatedAt) { return 1; }
    }

    private static final class FakeAssetFiles implements AssetFileRepository {
        private final List<AssetFileEntity> rows = new ArrayList<>();
        public List<AssetFileEntity> listByAsset(String assetId) { return rows; }
        public int insert(AssetFileEntity file) { rows.add(file); return 1; }
    }
}
