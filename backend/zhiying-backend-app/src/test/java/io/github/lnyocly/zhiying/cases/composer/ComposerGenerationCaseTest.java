package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerDraftRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerQuoteResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerReferenceRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionResponseDTO;
import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.SubscriptionEntity;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerQuoteRepository;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerQuote;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertThrows;

class ComposerGenerationCaseTest {
    private final ObjectMapper json = new ObjectMapper();
    private final FakeProjects projects = new FakeProjects();
    private final FakeQuotes quotes = new FakeQuotes();
    private final FakeSubmissions submissions = new FakeSubmissions();
    private final FakeAccounts accounts = new FakeAccounts(100);
    private final FakeLedger ledger = new FakeLedger();
    private final FakeTextProvider provider = new FakeTextProvider();
    private ComposerGenerationCaseImpl service;

    @BeforeEach
    void setUp() {
        CreditCaseImpl creditCase = new CreditCaseImpl(accounts, ledger);
        SubscriptionCaseImpl subscriptionCase = new SubscriptionCaseImpl(new FakeSubscriptions());
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, creditCase, subscriptionCase,
                new FakeModels(), null, provider, null, null, json, 300,false);
    }

    @Test
    void submitDeduplicatesActiveGenerationForSameShotAcrossUsers() {
        // 协作 P0：队友（user-2）已对同一镜 node-1 有活跃生成——本次提交直接复用，不新建不冻结
        submissions.values.put("sub-mate", new ComposerSubmission(
                "sub-mate", "user-2", "mate-request", "quote-x", "fp",
                "{\"projectId\":\"project-1\",\"nodeId\":\"node-1\"}",
                "queued", "image", null, 1, 0, 0, "{}", null, null, Instant.now(), Instant.now()));

        ComposerDraftRequestDTO draft = draft("画一张定妆照", "request-dup", "image", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO response =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        assertEquals("sub-mate", response.submissionId());
        assertEquals("queued", response.status());
        assertEquals(0, accounts.freezeCalls);
        assertEquals(1, submissions.values.size());
    }

    @Test
    void quoteAndSubmitReplayReserveOnce() {
        ComposerDraftRequestDTO draft = draft("写一段 Markdown", "request-1", "text", "generate", List.of());

        ComposerQuoteResponseDTO firstQuote = service.quote(draft);
        ComposerQuoteResponseDTO replayQuote = service.quote(draft);
        ComposerSubmissionResponseDTO first = service.submit(new ComposerSubmissionRequestDTO(firstQuote.quoteId(), draft));
        ComposerSubmissionResponseDTO replay = service.submit(new ComposerSubmissionRequestDTO(firstQuote.quoteId(), draft));

        assertEquals(firstQuote.quoteId(), replayQuote.quoteId());
        assertEquals("succeeded", first.status());
        assertEquals(first.submissionId(), replay.submissionId());
        assertEquals(1, provider.calls.get());
        assertEquals(99, accounts.balance);
        assertEquals(1, accounts.freezeCalls);
        assertEquals(1, ledger.countByRef("composer_freeze", first.submissionId()));
        assertEquals(1, ledger.countByRef("composer_settle", first.submissionId()));
    }

    @Test
    void quoteWarningsAreDisplayReadyText() {
        // 校验通过是正常路径：确认卡直接展示 warnings，不得出现 assets_validated 之类机器码。
        ComposerDraftRequestDTO plain = draft("写一段 Markdown", "request-warnings-plain", "text", "generate", List.of());
        assertTrue(service.quote(plain).warnings().isEmpty());

        // autolink 命中：中文计数文案，不含机器码前缀。
        ComposerDraftRequestDTO linked = new ComposerDraftRequestDTO("1", "project-1", "node-1", "text", "text",
                "generate", "把雨夜画出来", null, List.of(), "gpt-5.6-sol",
                Map.of("workspaceNodes", List.of(Map.of("id", "node-9", "title", "雨夜", "kind", "text"))),
                "request-warnings-linked");
        List<String> warnings = service.quote(linked).warnings();
        assertEquals(List.of("已自动关联 1 个引用"), warnings);
    }

    @Test
    void asyncSubmitIsCompletedByDurableWorkerTick() {
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider, null, null, json, 300, true);
        ComposerDraftRequestDTO draft = draft("异步生成", "async-request", "text", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);

        ComposerSubmissionResponseDTO queued = service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        assertEquals("queued", queued.status());
        assertEquals(0, queued.progress());
        new ComposerSubmissionWorker(submissions, service).tick();
        ComposerSubmissionResponseDTO completed = service.get(queued.submissionId());
        assertEquals("succeeded", completed.status());
        assertEquals(100, completed.progress());
    }

    @Test
    void synchronousClaimHandoffReturnsRunningWithoutProviderOrRefund() {
        submissions.loseNextClaimToWorker = true;
        ComposerDraftRequestDTO draft = draft("竞争认领", "claim-handoff", "text", "generate", List.of());
        ComposerSubmissionResponseDTO result = service.submit(new ComposerSubmissionRequestDTO(service.quote(draft).quoteId(), draft));
        assertEquals("running", result.status());
        assertEquals(0, provider.calls.get()); assertEquals(99, accounts.balance);
        assertEquals(1, accounts.frozen); assertEquals(0, ledger.countByRef("composer_refund", result.submissionId()));
    }

    @Test
    void reclaimedSubmissionFailsClosedWithoutCallingProviderAgain() {
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider, null, null, json, 300, true);
        ComposerDraftRequestDTO draft = draft("恢复", "reclaim-request", "text", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO queued = service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));
        ComposerSubmission value = submissions.values.get(queued.submissionId());
        submissions.values.put(value.submissionId(), new ComposerSubmission(value.submissionId(), value.userId(),
                value.clientRequestId(), value.quoteId(), value.draftFingerprint(), value.draftJson(), "running",
                value.modality(), value.taskId(), value.reservedCredits(), 10, 1, value.resultJson(), null, null,
                value.createdAt(), Instant.now().minusSeconds(1)));

        new ComposerSubmissionWorker(submissions, service).tick();

        ComposerSubmissionResponseDTO failed = service.get(queued.submissionId());
        assertEquals("failed", failed.status());
        assertEquals("provider_outcome_unknown", failed.error().code());
        assertEquals(0, provider.calls.get());
        assertEquals(100, accounts.balance);
    }

    @Test
    void staleWorkerCannotFinalizeAReclaimedSubmission() {
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider, null, null, json, 300, true);
        ComposerDraftRequestDTO draft = draft("旧 worker", "stale-worker", "text", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO queued = service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        ComposerSubmission firstClaim = submissions.claim(queued.submissionId(), "worker-1",
                Instant.now().plusSeconds(60), Instant.now()).orElseThrow();
        submissions.requeue(queued.submissionId(), Instant.now(), Instant.now());
        ComposerSubmission secondClaim = submissions.claim(queued.submissionId(), "worker-2",
                Instant.now().plusSeconds(60), Instant.now()).orElseThrow();

        service.processClaimed(firstClaim);

        assertEquals(0, provider.calls.get());
        assertEquals(2, secondClaim.attemptCount());
        assertEquals("running", service.get(queued.submissionId()).status());
    }

    @Test
    void cancellingQueuedSubmissionRefundsOnceAndWorkerSkipsIt() {
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider, null, null, json, 300, true);
        ComposerDraftRequestDTO draft = draft("取消", "cancel-request", "text", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO queued = service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        ComposerSubmissionResponseDTO cancelled = service.cancel(queued.submissionId());
        ComposerSubmissionResponseDTO replay = service.cancel(queued.submissionId());
        new ComposerSubmissionWorker(submissions, service).tick();

        assertEquals("cancelled", cancelled.status());
        assertEquals(cancelled.submissionId(), replay.submissionId());
        assertEquals("cancelled", service.get(queued.submissionId()).status());
        assertEquals(0, provider.calls.get());
        assertEquals(100, accounts.balance);
        assertEquals(1, ledger.countByRef("composer_refund", queued.submissionId()));
    }

    @Test
    void retryableProviderFailureFailsClosedAndRefunds() {
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider, null, null, json, 300, true);
        provider.failure = new TextGenerationPort.ProviderException("provider_timeout", "timeout", true);
        ComposerDraftRequestDTO draft = draft("重试", "retry-request", "text", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);

        ComposerSubmissionResponseDTO queued = service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));
        new ComposerSubmissionWorker(submissions, service).tick();

        ComposerSubmissionResponseDTO failed = service.get(queued.submissionId());
        assertEquals("failed", failed.status());
        assertEquals("provider_outcome_unknown", failed.error().code());
        assertEquals(100, accounts.balance);
    }

    @Test
    void reusingClientRequestIdForDifferentDraftIsRejected() {
        service.quote(draft("第一份", "same-id", "text", "generate", List.of()));

        ComposerProblem problem = assertThrows(ComposerProblem.class,
                () -> service.quote(draft("第二份", "same-id", "text", "generate", List.of())));

        assertEquals("idempotency_conflict", problem.code());
    }

    @Test
    void parameterKeyOrderDoesNotChangeTheIdempotencyFingerprint() {
        Map<String, Object> firstParameters = new java.util.LinkedHashMap<>();
        firstParameters.put("ratio", "16:9");
        firstParameters.put("count", 1);
        Map<String, Object> secondParameters = new java.util.LinkedHashMap<>();
        secondParameters.put("count", 1);
        secondParameters.put("ratio", "16:9");
        ComposerDraftRequestDTO first = new ComposerDraftRequestDTO("1", "project-1", "node-1", "text", "text",
                "generate", "同一份草稿", null, List.of(), "gpt-5.6-sol", firstParameters, "ordered-id");
        ComposerDraftRequestDTO second = new ComposerDraftRequestDTO("1", "project-1", "node-1", "text", "text",
                "generate", "同一份草稿", null, List.of(), "gpt-5.6-sol", secondParameters, "ordered-id");

        ComposerQuoteResponseDTO firstQuote = service.quote(first);
        ComposerQuoteResponseDTO secondQuote = service.quote(second);

        assertEquals(firstQuote.quoteId(), secondQuote.quoteId());
    }

    @Test
    void expiredQuoteCannotBeSubmitted() {
        ComposerDraftRequestDTO draft = draft("过期报价", "expire-id", "text", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerQuote stored = quotes.byId(quote.quoteId()).orElseThrow();
        quotes.update(new ComposerQuote(stored.quoteId(), stored.userId(), stored.clientRequestId(),
                stored.draftFingerprint(), stored.draftJson(), stored.projectId(), stored.nodeId(), stored.modelId(),
                stored.modality(), stored.operation(), stored.estimatedCredits(), stored.balance(),
                Instant.now().minusSeconds(1), stored.warningsJson(), stored.createdAt()));

        ComposerProblem problem = assertThrows(ComposerProblem.class,
                () -> service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft)));

        assertEquals("quote_expired", problem.code());
        assertEquals(100, accounts.balance);
    }

    @Test
    void providerFailureRefundsReservedCredits() {
        provider.failure = new TextGenerationPort.ProviderException("provider_timeout", "timeout", true);
        ComposerDraftRequestDTO draft = draft("请求超时", "failure-id", "text", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);

        ComposerSubmissionResponseDTO result = service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        assertEquals("failed", result.status());
        assertEquals("provider_outcome_unknown", result.error().code());
        assertEquals(100, accounts.balance);
        assertEquals(0, accounts.frozen);
        assertEquals(1, ledger.countByRef("composer_refund", result.submissionId()));
    }

    @Test
    void emptyProviderResponseKeepsItsStableErrorCode() {
        provider.empty = true;
        ComposerDraftRequestDTO draft = draft("空响应", "empty-response-id", "text", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);

        ComposerSubmissionResponseDTO result = service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        assertEquals("failed", result.status());
        assertEquals("provider_empty_response", result.error().code());
        assertEquals(100, accounts.balance);
    }

    @Test
    void invalidPersistedSubmissionIsTerminalAndRefunded() {
        accounts.balance = 99;
        accounts.frozen = 1;
        ComposerSubmission persisted = new ComposerSubmission(
                "sub-corrupt", "user-1", "corrupt-request", "missing-quote", "fingerprint", "not-json",
                "running", "text", null, 1, 10, 0, "{}", null, null, Instant.now(), Instant.now());
        submissions.values.put(persisted.submissionId(), persisted);
        LedgerEntryEntity freeze = new LedgerEntryEntity();
        freeze.setId("ledger-corrupt-freeze");
        freeze.setUserId("user-1");
        freeze.setType("freeze");
        freeze.setAmount(-1);
        freeze.setRefType("composer_freeze");
        freeze.setRefId("sub-corrupt");
        ledger.insert(freeze);

        service.processClaimed(persisted);

        ComposerSubmission failed = submissions.values.get(persisted.submissionId());
        assertEquals("failed", failed.status());
        assertEquals("invalid_draft", failed.errorCode());
        assertEquals(100, accounts.balance);
        assertEquals(0, accounts.frozen);
    }

    @Test
    void unsupportedReferenceSlotIsRejectedBeforeQuote() {
        ComposerReferenceRequestDTO reference = new ComposerReferenceRequestDTO(
                "ref-1", "image-node", "image", "edge-1", "voice", 1, "asset-1");

        ComposerProblem problem = assertThrows(ComposerProblem.class,
                () -> service.quote(draft("带错误引用", "reference-id", "text", "generate", List.of(reference))));

        assertEquals("unsupported_reference_slot", problem.code());
        assertEquals(100, accounts.balance);
    }

    @Test
    void mediaSubmissionFailsExplicitlyWithoutReservation() {
        ComposerDraftRequestDTO draft = draft("生成视频", "video-id", "video", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);

        ComposerProblem problem = assertThrows(ComposerProblem.class,
                () -> service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft)));

        assertEquals("model_unavailable", problem.code());
        assertEquals(100, accounts.balance);
        assertEquals(0, accounts.freezeCalls);
    }

    @Test
    void byokModelListsAsUserScopeWithoutCreditCost() {
        FakeModels models = new FakeModels();
        models.routePlatforms = Map.of("image-model", Set.of("grok"));
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), models,
                new FakeUserCredentials(userKey("grok")), provider, null, null, json, 300, true);

        ModelCatalogItemResponseDTO byok = service.listModels("image").stream()
                .filter(item -> "image-model".equals(item.id())).findFirst().orElseThrow();
        assertEquals("user", byok.metadata().get("catalogScope"));
        assertEquals(Boolean.TRUE, byok.credentialReady());
        assertNull(byok.creditCost());
    }

    @Test
    void disabledCredentialKeepsByokEntryResidentButNotReady() {
        // 条目常驻看凭据存在性：停用行仍在 → 条目留在「我的模型」但 credentialReady=false，
        // 不显积分价（BYOK 条目永不标平台价）。
        FakeModels models = new FakeModels();
        models.routePlatforms = Map.of("image-model", Set.of("grok"));
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), models,
                new FakeUserCredentials(userKey("grok", false)), provider, null, null, json, 300, true);

        ModelCatalogItemResponseDTO byok = service.listModels("image").stream()
                .filter(item -> "image-model".equals(item.id())).findFirst().orElseThrow();
        assertEquals("user", byok.metadata().get("catalogScope"));
        assertEquals(Boolean.FALSE, byok.credentialReady());
        assertNull(byok.creditCost());
    }

    @Test
    void notReadyByokEntryRejectsQuoteAndSubmitWithoutFallback() {
        // fail-closed：凭据停用 → quote/resolve 直接拒绝，绝不静默回落平台凭据计费。
        FakeModels models = new FakeModels();
        models.routePlatforms = Map.of("image-model", Set.of("grok"));
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), models,
                new FakeUserCredentials(userKey("grok", false)), provider, null, null, json, 300, true);

        ComposerDraftRequestDTO draft = draft("停用的密钥", "byok-blocked", "image", "generate", List.of());
        ComposerProblem problem = assertThrows(ComposerProblem.class, () -> service.quote(draft));
        assertEquals("credential_required", problem.code());
        assertEquals(0, accounts.freezeCalls);
    }

    @Test
    void noCredentialStaysOfficialAndKeepsCreditCost() {
        // 无凭据：条目不常驻（没有凭据存在性），归官方域并照常标价——平台价通道不被 BYOK 吃掉。
        FakeModels models = new FakeModels();
        models.routePlatforms = Map.of("image-model", Set.of("grok"));
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), models,
                new FakeUserCredentials(), provider, null, null, json, 300, true);

        ModelCatalogItemResponseDTO official = service.listModels("image").stream()
                .filter(item -> "image-model".equals(item.id())).findFirst().orElseThrow();
        assertNull(official.metadata().get("catalogScope"));
        assertNull(official.credentialReady());
        assertEquals(Integer.valueOf(10), official.creditCost());
    }

    @Test
    void partiallyCoveredRoutesStayOfficialAndKeepCreditCost() {
        // image-model 有 grok+agnes 两条路由，用户只接入了 grok——未覆盖渠道会回落平台密钥，
        // 必须仍是官方域且按目录价计费（全或无，宁可过收不可泄漏）。
        FakeModels models = new FakeModels();
        models.routePlatforms = Map.of("image-model", Set.of("grok", "agnes"));
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), models,
                new FakeUserCredentials(userKey("grok")), provider, null, null, json, 300, true);

        ModelCatalogItemResponseDTO official = service.listModels("image").stream()
                .filter(item -> "image-model".equals(item.id())).findFirst().orElseThrow();
        assertNull(official.metadata().get("catalogScope"));
        assertNull(official.credentialReady());
        assertEquals(Integer.valueOf(10), official.creditCost());
    }

    @Test
    void byokQuoteChargesZeroCreditsAndSubmitSkipsFreeze() {
        FakeAccounts broke = new FakeAccounts(0);
        FakeModels models = new FakeModels();
        models.routePlatforms = Map.of("image-model", Set.of("grok"));
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(broke, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), models,
                new FakeUserCredentials(userKey("grok")), provider,
                new ComposerMediaGenerator(new FakeImageProvider(), null,
                        new GeneratedAssetRegistrar(new FakeAssets(), new FakeAssetFiles(), new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()),
                        new FakeAssetContentReader(), null),
                null, json, 300, false);

        ComposerDraftRequestDTO draft = draft("用户密钥出图", "byok-image", "image", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        assertEquals(0, quote.estimatedCredits());

        ComposerSubmissionResponseDTO submitted =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));
        assertEquals("succeeded", submitted.status());
        assertEquals(0, broke.freezeCalls);
        assertEquals(0, broke.balance);
    }

    @Test
    void scopeFlipBetweenQuoteAndSubmitForcesRequote() {
        FakeModels models = new FakeModels();
        models.routePlatforms = Map.of("image-model", Set.of("grok"));
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), models,
                new FakeUserCredentials(), provider, null, null, json, 300, true);
        ComposerDraftRequestDTO draft = draft("翻转", "byok-flip", "image", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        assertEquals(10, quote.estimatedCredits());

        // quote→submit 之间用户接入 grok 凭据，同草稿重新 resolve 为 user 域（0 积分）——旧报价失真必须拒。
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), models,
                new FakeUserCredentials(userKey("grok")), provider, null, null, json, 300, true);
        ComposerProblem problem = assertThrows(ComposerProblem.class,
                () -> service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft)));

        assertEquals("quote_mismatch", problem.code());
        assertEquals(0, accounts.freezeCalls);
    }

    // ---- C3：项目级高成本动作策略 ----

    @Test
    void restrictedEditorIsBlockedOnVideoQuoteAndSubmitButKeepsImageGeneration() {
        projects.role = ProjectRepository.ROLE_EDITOR;
        projects.policy = new ProjectActionPolicy(true, false);
        service = composerWithGuard();

        ApiProblem quoteDenied = assertThrows(ApiProblem.class,
                () -> service.quote(draft("视频镜头", "video-blocked", "video", "generate", List.of())));
        assertEquals("project_action_restricted", quoteDenied.code());
        assertEquals(403, quoteDenied.status().value());

        ComposerDraftRequestDTO videoDraft = draft("视频镜头", "video-blocked-2", "video", "generate", List.of());
        ApiProblem submitDenied = assertThrows(ApiProblem.class,
                () -> service.submit(new ComposerSubmissionRequestDTO("quo_blocked", videoDraft)));
        assertEquals("project_action_restricted", submitDenied.code());

        ComposerDraftRequestDTO imageDraft = draft("定妆照", "image-allowed", "image", "generate", List.of());
        assertEquals("image", service.quote(imageDraft).modality(), "图片生成不受视频开关阻断");
    }

    @Test
    void ownerKeepsVideoGenerationWhenTheEditorSwitchIsOff() {
        projects.role = ProjectRepository.ROLE_OWNER;
        projects.policy = new ProjectActionPolicy(false, false);
        service = composerWithGuard();

        assertEquals("video", service.quote(draft("视频镜头", "owner-video", "video", "generate", List.of())).modality());
    }

    private ComposerGenerationCaseImpl composerWithGuard() {
        return new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider, null, null, json,
                300, false, new ProjectAccessGuard(projects, () -> "user-1"));
    }

    private ComposerDraftRequestDTO draft(
            String prompt,
            String requestId,
            String modality,
            String operation,
            List<ComposerReferenceRequestDTO> references
    ) {
        return new ComposerDraftRequestDTO("1", "project-1", "node-1", modality, modality, operation,
                prompt, null, references,
                switch (modality) {
                    case "text" -> "gpt-5.6-sol";
                    case "image" -> "image-model";
                    default -> "video-model";
                },
                Map.of(), requestId);
    }

    private static final class FakeProjects implements ProjectRepository {
        private final ProjectEntity project;
        private String role = ROLE_OWNER;
        private ProjectActionPolicy policy = ProjectActionPolicy.ALLOW_ALL;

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
            return findOwned(projectId, userId) != null ? role : null;
        }
        public ProjectActionPolicy findActionPolicy(String projectId) { return policy; }
        public int insert(ProjectEntity value) { return 1; }
        public int updateOwned(ProjectEntity value) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
    }

    private static final class FakeModels implements ModelCatalogRepository {
        private Map<String, Set<String>> routePlatforms = Map.of();
        public List<Map<String, Object>> listEnabled(String modality) {
            if ("video".equals(modality)) return List.of(video());
            if ("image".equals(modality)) return List.of(image());
            return List.of(text());
        }
        public Map<String, Set<String>> enabledRoutePlatformCodes() { return routePlatforms; }
        public Map<String, Object> findById(String id) {
            if ("video-model".equals(id)) return video();
            if ("image-model".equals(id)) return image();
            return text();
        }
        private static Map<String, Object> image() {
            Map<String, Object> capabilities = Map.of(
                    "supportedOperations", List.of("generate"),
                    "supportedReferenceSlots", List.of("text", "image"));
            return row("image-model", "image", "grok", capabilities, 10);
        }
        private static Map<String, Object> text() {
            Map<String, Object> capabilities = Map.of(
                    "supportedOperations", List.of("generate", "translate", "polish", "rewrite"),
                    "supportedReferenceSlots", List.of("text", "image", "reference"),
                    "maxPromptCharacters", 20000);
            return row("gpt-5.6-sol", "chat", "specai", capabilities, 1);
        }
        private static Map<String, Object> video() {
            Map<String, Object> capabilities = Map.of(
                    "supportedOperations", List.of("generate"),
                    "supportedReferenceSlots", List.of("text", "image"),
                    "supportedGenerationTypes", List.of("text-to-video"));
            return row("video-model", "video", "seedance", capabilities, 50);
        }
        private static Map<String, Object> row(String id, String modality, String provider,
                                                Map<String, Object> capabilities, int cost) {
            Map<String, Object> row = new HashMap<>();
            row.put("id", id); row.put("modality", modality); row.put("providerId", provider);
            row.put("protocol", "openai_chat_completions"); row.put("displayName", id);
            row.put("enabled", true); row.put("supportsVision", false); row.put("supportsTools", false);
            row.put("creditCost", cost); row.put("minModelTier", "free");
            row.put("metadataJson", Map.of("composerCapabilities", capabilities));
            return row;
        }
    }

    private static UserProviderCredential userKey(String platformCode) {
        return userKey(platformCode, true);
    }

    private static UserProviderCredential userKey(String platformCode, boolean enabled) {
        return new UserProviderCredential("uc-" + platformCode, "user-1", platformCode, null,
                "cipher", "1234", enabled, Instant.now(), Instant.now());
    }

    /** owner 边界的内存凭据仓——只回 ownerUserId 匹配的启用凭据。 */
    private static final class FakeUserCredentials implements UserProviderCredentialRepository {
        private final List<UserProviderCredential> rows;
        private FakeUserCredentials(UserProviderCredential... rows) { this.rows = List.of(rows); }
        public List<UserProviderCredential> listByOwner(String ownerUserId) {
            return rows.stream().filter(c -> c.ownerUserId().equals(ownerUserId)).toList();
        }
        public Optional<UserProviderCredential> find(String ownerUserId, String platformCode) {
            return rows.stream()
                    .filter(c -> c.ownerUserId().equals(ownerUserId) && c.platformCode().equals(platformCode))
                    .findFirst();
        }
        public List<UserProviderCredential> listEnabledByOwner(String ownerUserId) {
            return rows.stream().filter(c -> c.ownerUserId().equals(ownerUserId) && c.enabled()).toList();
        }
        public UserProviderCredential save(UserProviderCredential credential) { return credential; }
        public boolean delete(String ownerUserId, String platformCode) { return false; }
    }

    private static final class FakeTextProvider implements TextGenerationPort {
        private final AtomicInteger calls = new AtomicInteger();
        private ProviderException failure;
        private boolean empty;
        private CountDownLatch gate;
        public boolean isConfigured() { return true; }
        public String defaultModelId() { return "gpt-5.6-sol"; }
        public ChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history) throws Exception {
            calls.incrementAndGet();
            if (gate != null) gate.await();
            if (failure != null) throw failure;
            if (empty) return new ChatResult("", "specai", modelId, "openai_chat_completions", 0, 0, true);
            return new ChatResult("# 结果\n\n- 成功", "specai", modelId, "openai_chat_completions", 2, 3, true);
        }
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
        public Optional<ComposerQuote> findById(String id, String userId) { return byId(id).filter(q -> q.userId().equals(userId)); }
        public Optional<ComposerQuote> findByClientRequestId(String userId, String requestId) {
            return values.values().stream().filter(q -> q.userId().equals(userId) && q.clientRequestId().equals(requestId)).findFirst();
        }
        public boolean insertIfAbsent(ComposerQuote value) {
            if (values.values().stream().anyMatch(q -> q.userId().equals(value.userId()) && q.clientRequestId().equals(value.clientRequestId()))) return false;
            values.put(value.quoteId(), value); return true;
        }
        public void update(ComposerQuote value) { values.put(value.quoteId(), value); }
        Optional<ComposerQuote> byId(String id) { return Optional.ofNullable(values.get(id)); }
    }

    private static final class FakeSubmissions implements ComposerSubmissionRepository {
        private final Map<String, ComposerSubmission> values = new ConcurrentHashMap<>();
        private boolean loseNextClaimToWorker;
        public Optional<ComposerSubmission> findById(String id, String userId) { return Optional.ofNullable(values.get(id)).filter(s -> s.userId().equals(userId)); }
        public Optional<ComposerSubmission> findByIdForWorker(String id) { return Optional.ofNullable(values.get(id)); }
        public Optional<ComposerSubmission> findByClientRequestId(String userId, String requestId) {
            return values.values().stream().filter(s -> s.userId().equals(userId) && s.clientRequestId().equals(requestId)).findFirst();
        }
        public boolean insertIfAbsent(ComposerSubmission value) {
            if (values.values().stream().anyMatch(s -> s.userId().equals(value.userId()) && s.clientRequestId().equals(value.clientRequestId()))) return false;
            values.put(value.submissionId(), value); return true;
        }
        public int update(ComposerSubmission value) { values.put(value.submissionId(), value); return 1; }

        public Optional<ComposerSubmission> findActiveByShot(String projectId, String nodeId) {
            return values.values().stream().filter(s -> isActiveInProject(s, projectId)
                    && draftJsonOf(s).contains("\"nodeId\":\"" + nodeId + "\"")).findFirst();
        }

        public int countActiveByProject(String projectId) {
            return (int) values.values().stream().filter(s -> isActiveInProject(s, projectId)).count();
        }

        private static boolean isActiveInProject(ComposerSubmission s, String projectId) {
            return ("queued".equals(s.status()) || "running".equals(s.status()))
                    && draftJsonOf(s).contains("\"projectId\":\"" + projectId + "\"");
        }

        private static String draftJsonOf(ComposerSubmission s) {
            return s.draftJson() == null ? "" : s.draftJson();
        }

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
                            // 与 JDBC 一致：已桥接给 generation 任务的 running 行不再重派
                            || ("running".equals(value.status()) && value.taskId() == null))
                    .limit(Math.max(1, limit))
                    .toList();
        }

        public Optional<ComposerSubmission> claim(String id, String leaseOwner, Instant leaseUntil, Instant now) {
            ComposerSubmission value = values.get(id);
            if (value == null || ("running".equals(value.status()) && (value.updatedAt().isAfter(now) || value.taskId() != null))) {
                return Optional.empty();
            }
            if (loseNextClaimToWorker) {
                loseNextClaimToWorker = false;
                values.put(id, new ComposerSubmission(value.submissionId(), value.userId(), value.clientRequestId(),
                        value.quoteId(), value.draftFingerprint(), value.draftJson(), "running", value.modality(),
                        value.taskId(), value.reservedCredits(), value.progress(), value.attemptCount() + 1, value.resultJson(),
                        value.errorCode(), value.errorMessage(), value.createdAt(), now));
                return Optional.empty();
            }
            ComposerSubmission running = new ComposerSubmission(value.submissionId(), value.userId(), value.clientRequestId(),
                     value.quoteId(), value.draftFingerprint(), value.draftJson(), "running", value.modality(),
                     value.taskId(), value.reservedCredits(), value.progress(), value.attemptCount() + 1, value.resultJson(), value.errorCode(),
                     value.errorMessage(), value.createdAt(), now);
            values.put(id, running);
            return Optional.of(running);
        }

        public int reclaimExpired(Instant now) { return 0; }

        public int requeue(String id, Instant nextAttemptAt, Instant now) {
            ComposerSubmission value = values.get(id);
            if (value == null) return 0;
            ComposerSubmission queued = new ComposerSubmission(value.submissionId(), value.userId(), value.clientRequestId(),
                    value.quoteId(), value.draftFingerprint(), value.draftJson(), "queued", value.modality(),
                    value.taskId(), value.reservedCredits(), 1, value.attemptCount(), value.resultJson(), value.errorCode(),
                    value.errorMessage(), value.createdAt(), now);
            values.put(id, queued);
            return 1;
        }
    }
    @Test
    void imageSubmitStoresResultAndReturnsAssetIds() {
        FakeImageProvider images = new FakeImageProvider();
        FakeAssets assets = new FakeAssets();
        FakeAssetFiles assetFiles = new FakeAssetFiles();
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider,
                new ComposerMediaGenerator(images, null, new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()), new FakeAssetContentReader(), null),
                null, json, 300, false);

        ComposerDraftRequestDTO draft = draft("一只红苹果", "image-request", "image", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO submitted =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        assertEquals("succeeded", submitted.status());
        assertEquals("project-1", images.projectId);
        assertEquals("image-model", images.model);
        assertEquals(1, submitted.result().assetIds().size());
        assertEquals(1, assets.rows.size());
        assertEquals("project-1", assets.rows.get(0).getProjectId());
        assertEquals("user-1", assets.rows.get(0).getOwnerUserId());
        assertEquals("storage://generated/a.png", assets.rows.get(0).getStorageUri());
        assertEquals(1, assetFiles.rows.size());
    }

    @Test
    void imageSubmitWithSourceAssetEditsInsteadOfGenerating() {
        // 图生图/编辑：parameters.image.sourceAssetIds 非空 → 走 edit 路径（源图 data URI 交给供应商）。
        FakeImageProvider images = new FakeImageProvider();
        FakeAssets assets = new FakeAssets();
        FakeAssetFiles assetFiles = new FakeAssetFiles();
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider,
                new ComposerMediaGenerator(images, null, new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()), new FakeAssetContentReader(), null),
                null, json, 300, false);

        ComposerDraftRequestDTO plain = draft("把苹果变蓝", "image-edit-1", "image", "generate", List.of());
        ComposerDraftRequestDTO withSource = new ComposerDraftRequestDTO(
                plain.schemaVersion(), plain.projectId(), plain.nodeId(), plain.nodeKind(), plain.modality(),
                plain.operation(), plain.prompt(), plain.richText(), plain.references(), plain.modelId(),
                java.util.Map.of("image", java.util.Map.of("sourceAssetIds", List.of("ast_source"))),
                plain.clientRequestId());
        ComposerQuoteResponseDTO quote = service.quote(withSource);
        ComposerSubmissionResponseDTO submitted =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), withSource));

        assertEquals("succeeded", submitted.status());
        assertNotNull(images.lastEditSource);
        assertTrue(images.lastEditSource.startsWith("data:image/png;base64,"));
        assertEquals(1, submitted.result().assetIds().size());
    }

    @Test
    void imageEditForwardsNormalizedReferenceStrength() {
        // 即梦式 referenceStrength 0~100 → 网关 strength 0.0~1.0；缺省不传（null）。
        FakeImageProvider images = new FakeImageProvider();
        FakeAssets assets = new FakeAssets();
        FakeAssetFiles assetFiles = new FakeAssetFiles();
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider,
                new ComposerMediaGenerator(images, null, new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()), new FakeAssetContentReader(), null),
                null, json, 300, false);

        ComposerDraftRequestDTO plain = draft("做同款", "image-edit-strength", "image", "generate", List.of());
        ComposerDraftRequestDTO withStrength = new ComposerDraftRequestDTO(
                plain.schemaVersion(), plain.projectId(), plain.nodeId(), plain.nodeKind(), plain.modality(),
                plain.operation(), plain.prompt(), plain.richText(), plain.references(), plain.modelId(),
                java.util.Map.of("image", java.util.Map.of(
                        "sourceAssetIds", List.of("ast_source"), "referenceStrength", 65)),
                plain.clientRequestId());
        ComposerQuoteResponseDTO quote = service.quote(withStrength);
        service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), withStrength));

        assertEquals(0.65, images.lastEditStrength, 1e-9);

        ComposerDraftRequestDTO withoutStrength = new ComposerDraftRequestDTO(
                plain.schemaVersion(), plain.projectId(), plain.nodeId(), plain.nodeKind(), plain.modality(),
                plain.operation(), plain.prompt(), plain.richText(), plain.references(), plain.modelId(),
                java.util.Map.of("image", java.util.Map.of("sourceAssetIds", List.of("ast_source"))),
                plain.clientRequestId() + "-x");
        ComposerQuoteResponseDTO secondQuote = service.quote(withoutStrength);
        service.submit(new ComposerSubmissionRequestDTO(secondQuote.quoteId(), withoutStrength));

        assertNull(images.lastEditStrength);
    }

    @Test
    void imageSubmitFailsAndRefundsWhenProviderUnconfigured() {
        FakeImageProvider images = new FakeImageProvider();
        images.failWith = new IllegalStateException("image generation provider is not configured");
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, provider,
                new ComposerMediaGenerator(images, null, new GeneratedAssetRegistrar(new FakeAssets(), new FakeAssetFiles(), new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()), new FakeAssetContentReader(), null),
                null, json, 300, false);

        ComposerDraftRequestDTO draft = draft("一只红苹果", "image-fail", "image", "generate", List.of());
        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO submitted =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        assertEquals("failed", submitted.status());
        assertEquals(100, accounts.findById("user-1").getBalance());
    }

    private static final class FakeImageProvider implements ImageGenerationPort {
        private String projectId;
        private String model;
        private RuntimeException failWith;

        public boolean isConfigured() { return true; }
        public boolean isEditConfigured() { return true; }

        public List<StorageService.StoredFile> generate(String userId, String projectId, String model, String prompt,
                                                        String size, int count) {
            if (failWith != null) throw failWith;
            this.projectId = projectId;
            this.model = model;
            return List.of(new StorageService.StoredFile(
                    "storage://generated/a.png", "sha-1", 1024, "a.png", "image/png"));
        }

        private String lastEditSource;
        private Double lastEditStrength;
        public List<StorageService.StoredFile> edit(String userId, String projectId, String model, String prompt,
                                                    List<String> sourceImages, String maskImage, String size, int n,
                                                    Double strength) {
            this.lastEditSource = sourceImages.isEmpty() ? null : sourceImages.get(0);
            this.lastEditStrength = strength;
            return generate(userId, projectId, model, prompt, size, n);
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

    /** 图生图/编辑源图读取桩：返回固定 1 字节内容。 */
    private static final class FakeAssetContentReader implements io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader {
        public StorageService.StoredContent read(String projectId, String assetId) {
            return new StorageService.StoredContent(new byte[]{1}, "image/png");
        }
    }

    private static final class FakeAssetFiles implements AssetFileRepository {
        private final List<AssetFileEntity> rows = new ArrayList<>();
        public List<AssetFileEntity> listByAsset(String assetId) { return rows; }
        public int insert(AssetFileEntity file) { rows.add(file); return 1; }
    }

}
