package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerDraftRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerQuoteResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerQuoteRepository;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerQuote;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class ComposerGenerationCaseImpl implements IComposerGenerationCase {
    private final CurrentUserPort currentUser;
    private final ProjectRepository projects;
    private final ComposerQuoteRepository quotes;
    private final ComposerSubmissionRepository submissions;
    private final CreditCaseImpl credits;
    private final SubscriptionCaseImpl subscriptions;
    private final UserProviderCredentialRepository userCredentials;
    private final TextGenerationPort textProvider;
    private final ComposerMediaGenerator media;
    private final ComposerVideoTaskBridge video;
    private final ComposerDraftMapper drafts;
    private final ComposerModelPolicy models;
    private final ComposerPayloadMapper payloads;
    private final ObjectMapper objectMapper;
    private final ComposerSubmissionTerminalWriter terminals;
    private final long quoteTtlSeconds;
    private final boolean asyncEnabled;
    /** 协作 P0：项目级并发闸门（服务端权威，前端 per-client 队列在多人下不够）。 */
    private final int projectImageConcurrency;
    private final int projectVideoConcurrency;
    /** C3：项目级高成本动作策略；null 只在无持久化的兼容 wiring 里出现。 */
    private final ProjectAccessGuard accessGuard;

    /** 闸门默认值与下限（@Value 默认走配置文件，这两个常量供 test 重载与钳制用）。 */
    private static final int DEFAULT_PROJECT_IMAGE_CONCURRENCY = 4;
    private static final int DEFAULT_PROJECT_VIDEO_CONCURRENCY = 2;
    private static final int MIN_PROJECT_CONCURRENCY = 1;

    @Autowired
    public ComposerGenerationCaseImpl(
            CurrentUserPort currentUser,
            ProjectRepository projects,
            ComposerQuoteRepository quotes,
            ComposerSubmissionRepository submissions,
            CreditCaseImpl credits,
            SubscriptionCaseImpl subscriptions,
            ModelCatalogRepository modelCatalog,
            UserProviderCredentialRepository userCredentials,
            @Qualifier("specAiTextGenerationPort") TextGenerationPort textProvider,
            ComposerMediaGenerator media,
            ComposerVideoTaskBridge video,
            ObjectMapper objectMapper,
            PlatformTransactionManager transactionManager,
            @Value("${zhiying.composer.quote-ttl-seconds:300}") long quoteTtlSeconds,
            @Value("${zhiying.composer.async:true}") boolean asyncEnabled,
            @Value("${zhiying.composer.project-image-concurrency:4}") int projectImageConcurrency,
            @Value("${zhiying.composer.project-video-concurrency:2}") int projectVideoConcurrency,
            ProjectAccessGuard accessGuard
    ) {
        this.currentUser = currentUser;
        this.projects = projects;
        this.quotes = quotes;
        this.submissions = submissions;
        this.credits = credits;
        this.subscriptions = subscriptions;
        this.userCredentials = userCredentials;
        this.textProvider = textProvider;
        this.media = media;
        this.video = video;
        this.drafts = new ComposerDraftMapper(objectMapper);
        this.models = new ComposerModelPolicy(modelCatalog, textProvider, objectMapper);
        this.payloads = new ComposerPayloadMapper(objectMapper);
        this.objectMapper = objectMapper;
        this.terminals = new ComposerSubmissionTerminalWriter(submissions, credits, this.drafts, this.payloads,
                transactionManager);
        this.quoteTtlSeconds = Math.max(30, quoteTtlSeconds);
        this.asyncEnabled = asyncEnabled;
        this.projectImageConcurrency = Math.max(MIN_PROJECT_CONCURRENCY, projectImageConcurrency);
        this.projectVideoConcurrency = Math.max(MIN_PROJECT_CONCURRENCY, projectVideoConcurrency);
        this.accessGuard = accessGuard;
    }

    /** Test-facing overload: no external transaction manager. */
    public ComposerGenerationCaseImpl(
            CurrentUserPort currentUser,
            ProjectRepository projects,
            ComposerQuoteRepository quotes,
            ComposerSubmissionRepository submissions,
            CreditCaseImpl credits,
            SubscriptionCaseImpl subscriptions,
            ModelCatalogRepository modelCatalog,
            UserProviderCredentialRepository userCredentials,
            TextGenerationPort textProvider,
            ComposerMediaGenerator media,
            ComposerVideoTaskBridge video,
            ObjectMapper objectMapper,
            long quoteTtlSeconds,
            boolean asyncEnabled
    ) {
        this(currentUser, projects, quotes, submissions, credits, subscriptions, modelCatalog,
                userCredentials, textProvider, media, video, objectMapper, null, quoteTtlSeconds,
                asyncEnabled, DEFAULT_PROJECT_IMAGE_CONCURRENCY, DEFAULT_PROJECT_VIDEO_CONCURRENCY, null);
    }

    /** Test-facing overload carrying the C3 action-policy guard. */
    public ComposerGenerationCaseImpl(
            CurrentUserPort currentUser,
            ProjectRepository projects,
            ComposerQuoteRepository quotes,
            ComposerSubmissionRepository submissions,
            CreditCaseImpl credits,
            SubscriptionCaseImpl subscriptions,
            ModelCatalogRepository modelCatalog,
            UserProviderCredentialRepository userCredentials,
            TextGenerationPort textProvider,
            ComposerMediaGenerator media,
            ComposerVideoTaskBridge video,
            ObjectMapper objectMapper,
            long quoteTtlSeconds,
            boolean asyncEnabled,
            ProjectAccessGuard accessGuard
    ) {
        this(currentUser, projects, quotes, submissions, credits, subscriptions, modelCatalog,
                userCredentials, textProvider, media, video, objectMapper, null, quoteTtlSeconds,
                asyncEnabled, DEFAULT_PROJECT_IMAGE_CONCURRENCY, DEFAULT_PROJECT_VIDEO_CONCURRENCY, accessGuard);
    }

    @Override
    public List<ModelCatalogItemResponseDTO> listModels(String modality) {
        String userId = currentUser.userId();
        return models.list(modality, byokConfiguredPlatforms(userId), byokPlatforms(userId));
    }

    /** 该用户已启用 BYOK 凭据覆盖的平台集（credentialReady/计费判据）；测试构造允许 repo 为空。 */
    private Set<String> byokPlatforms(String userId) {
        return userCredentials == null ? Set.of() : userCredentials.enabledPlatformCodes(userId);
    }

    /** 该用户已配置 BYOK 凭据的平台集（含停用行，常驻判据）。 */
    private Set<String> byokConfiguredPlatforms(String userId) {
        return userCredentials == null ? Set.of() : userCredentials.configuredPlatformCodes(userId);
    }

    @Override
    @Transactional
    public ComposerQuoteResponseDTO quote(ComposerDraftRequestDTO request) {
        String userId = currentUser.userId();
        ComposerDraft draft = drafts.map(request);
        requireOwnedProject(draft.projectId(), userId);
        requireVideoPolicy(draft, userId);
        ComposerReferenceSupport.validateReferences(draft);
        List<io.github.lnyocly.zhiying.domain.composer.model.ComposerReference> linked =
                ComposerReferenceSupport.autoLinkReferences(draft);
        draft = ComposerReferenceSupport.withLinkedReferences(draft, linked);
        draft = ComposerReferenceSupport.withEnhancedPrompt(draft);
        ComposerModelPolicy.ResolvedModel model =
                models.resolve(draft, byokConfiguredPlatforms(userId), byokPlatforms(userId));
        requireTier(userId, model);
        // BYOK：模型全部可服务渠道走用户密钥 → 不冻结平台积分。
        int chargeCredits = model.userScoped() ? 0 : model.creditCost();

        String fingerprint = drafts.fingerprint(draft);
        Instant now = Instant.now();
        ComposerQuote existing = quotes.findByClientRequestId(userId, draft.clientRequestId()).orElse(null);
        if (existing != null) {
            requireSameFingerprint(existing.draftFingerprint(), fingerprint);
            if (existing.expiresAt().isAfter(now)) return payloads.quote(existing);
        }

        int balance = credits.balance(userId);
        if (balance < chargeCredits) throw insufficient(chargeCredits, balance);
        // warnings 为确认卡直接展示文案（中文），机器码不得下发。校验通过是正常路径
        // （失败已在 validateReferences 抛 validation_error），不再发成功 noise。
        List<String> warnings = new ArrayList<>();
        if (!supportsModality(draft.modality())) warnings.add("该模态的 Composer 生成尚未接入：" + draft.modality());
        if (!linked.isEmpty()) warnings.add("已自动关联 " + linked.size() + " 个引用");

        ComposerQuote quote = new ComposerQuote(
                existing == null ? id("quo") : existing.quoteId(), userId, draft.clientRequestId(), fingerprint,
                drafts.writeJson(draft), draft.projectId(), draft.nodeId(), model.id(), draft.modality(),
                draft.operation(), chargeCredits, balance, now.plusSeconds(quoteTtlSeconds),
                drafts.writeJson(warnings), now);
        if (existing != null) {
            quotes.update(quote);
            return payloads.quote(quote);
        }
        if (quotes.insertIfAbsent(quote)) return payloads.quote(quote);

        ComposerQuote raced = quotes.findByClientRequestId(userId, draft.clientRequestId())
                .orElseThrow(() -> conflict("报价幂等状态冲突，请重试。"));
        requireSameFingerprint(raced.draftFingerprint(), fingerprint);
        return payloads.quote(raced);
    }

    @Override
    @Transactional
    public ComposerSubmissionResponseDTO submit(ComposerSubmissionRequestDTO request) {
        if (request == null || request.quoteId() == null || request.quoteId().isBlank()) {
            throw invalid("quoteId 不能为空。");
        }
        String userId = currentUser.userId();
        ComposerDraft draft = drafts.map(request.draft());
        requireOwnedProject(draft.projectId(), userId);
        requireVideoPolicy(draft, userId);
        // 协作 P0：同镜活跃生成去重（唯一索引兜竞态），防两人对同一镜各点一次双倍扣费。
        if (draft.nodeId() != null && !draft.nodeId().isBlank()) {
            ComposerSubmission active = submissions.findActiveByShot(draft.projectId(), draft.nodeId()).orElse(null);
            if (active != null) {
                return payloads.submission(active);
            }
        }
        // 协作 P0：项目级并发闸门（前端 per-client 队列在多人下不构成上限）。
        int concurrencyCap = "video".equals(draft.modality()) ? projectVideoConcurrency : projectImageConcurrency;
        if (submissions.countActiveByProject(draft.projectId()) >= concurrencyCap) {
            throw new ComposerProblem(HttpStatus.TOO_MANY_REQUESTS, "project_generation_busy",
                    "项目内生成任务已达并发上限，请等待进行中的任务完成后再试。", true);
        }
        ComposerReferenceSupport.validateReferences(draft);
        List<io.github.lnyocly.zhiying.domain.composer.model.ComposerReference> linked =
                ComposerReferenceSupport.autoLinkReferences(draft);
        draft = ComposerReferenceSupport.withLinkedReferences(draft, linked);
        draft = ComposerReferenceSupport.withEnhancedPrompt(draft);
        String fingerprint = drafts.fingerprint(draft);

        ComposerSubmission existing = submissions.findByClientRequestId(userId, draft.clientRequestId()).orElse(null);
        if (existing != null) {
            requireSameSubmission(existing, request.quoteId(), fingerprint);
            return payloads.submission(existing);
        }

        ComposerModelPolicy.ResolvedModel model =
                models.resolve(draft, byokConfiguredPlatforms(userId), byokPlatforms(userId));
        requireTier(userId, model);
        ComposerQuote quote = quotes.findById(request.quoteId(), userId)
                .orElseThrow(() -> mismatch("报价不存在或不属于当前用户。"));
        Instant now = Instant.now();
        if (!quote.expiresAt().isAfter(now)) {
            throw new ComposerProblem(HttpStatus.CONFLICT, "quote_expired", "报价已过期，请重新获取。", true);
        }
        // BYOK 域在 quote→submit 之间翻转（凭据新增/删除/停用）会使冻结金额失真——强制重新报价。
        int expectedCredits = model.userScoped() ? 0 : model.creditCost();
        if (!quote.draftFingerprint().equals(fingerprint)
                || !quote.modelId().equals(model.id())
                || !quote.modality().equals(draft.modality())
                || !quote.operation().equals(draft.operation())
                || !quote.clientRequestId().equals(draft.clientRequestId())
                || quote.estimatedCredits() != expectedCredits) {
            throw mismatch("报价与当前草稿不匹配。" );
        }
        if (!supportsModality(draft.modality())) {
            throw new ComposerProblem(HttpStatus.UNPROCESSABLE_ENTITY, "model_unavailable",
                    "该模态的 Composer 生成尚未接入：" + draft.modality(), false);
        }

        ComposerSubmission queued = new ComposerSubmission(
                id("sub"), userId, draft.clientRequestId(), quote.quoteId(), fingerprint,
                drafts.writeJson(draft), "queued", draft.modality(), null, 0, 0, 0, "{}", null, null, now, now);
        if (!submissions.insertIfAbsent(queued)) {
            ComposerSubmission raced = submissions.findByClientRequestId(userId, draft.clientRequestId())
                    .orElseThrow(() -> conflict("提交幂等状态冲突，请重试。"));
            requireSameSubmission(raced, quote.quoteId(), fingerprint);
            return payloads.submission(raced);
        }

        if (quote.estimatedCredits() > 0
                && !credits.tryFreeze(userId, quote.estimatedCredits(), "composer_freeze", queued.submissionId())) {
            throw insufficient(quote.estimatedCredits(), credits.balance(userId));
        }
        ComposerSubmission reserved = ComposerSubmissionTerminalWriter.state(queued, "queued", quote.estimatedCredits(), 0, null, null, null);
        persist(reserved);
        if (asyncEnabled) {
            return payloads.submission(reserved);
        }
        ComposerSubmission claimed = submissions.claim(reserved.submissionId(), id("sync-lease"),
                        now.plusSeconds(120), now)
                .orElse(null);
        if (claimed == null) {
            return payloads.submission(submissions.findById(reserved.submissionId(), userId).orElse(reserved));
        }
        return processSubmission(claimed, draft, model, quote);
    }

    @Override
    public ComposerSubmissionResponseDTO get(String submissionId) {
        if (submissionId == null || submissionId.isBlank()) throw notFound();
        ComposerSubmission own = submissions.findById(submissionId, currentUser.userId()).orElse(null);
        if (own != null) {
            return payloads.submission(own);
        }
        // 协作 P0：队友的 submission（随画布同步）项目成员可读，轮询不再跨用户 404。
        return submissions.findByIdForWorker(submissionId)
                .filter(this::canReadSubmissionProject)
                .map(payloads::submission)
                .orElseThrow(ComposerGenerationCaseImpl::notFound);
    }

    private boolean canReadSubmissionProject(ComposerSubmission submission) {
        try {
            String projectId = objectMapper.readTree(submission.draftJson()).path("projectId").asText(null);
            if (projectId == null || projectId.isBlank()) return false;
            return projects.findRole(projectId, currentUser.userId()) != null;
        } catch (Exception exception) {
            return false;
        }
    }

    @Override
    @Transactional
    public ComposerSubmissionResponseDTO cancel(String submissionId) {
        if (submissionId == null || submissionId.isBlank()) throw notFound();
        ComposerSubmission current = submissions.findById(submissionId, currentUser.userId())
                .orElseThrow(ComposerGenerationCaseImpl::notFound);
        if (ComposerSubmissionTerminalWriter.isTerminal(current.status())) return payloads.submission(current);
        return terminals.cancel(current);
    }

    private void requireOwnedProject(String projectId, String userId) {
        String role = projects.findRole(projectId, userId);
        if (role == null) {
            throw invalid("项目不存在或无权访问。");
        }
        if (ProjectRepository.ROLE_VIEWER.equals(role)) {
            throw invalid("当前角色为只读，无权执行生成操作。");
        }
    }

    /** C3：视频模态受项目策略约束（editor 开关关闭 → 403 project_action_restricted）；其它模态不受限。 */
    private void requireVideoPolicy(ComposerDraft draft, String userId) {
        if (accessGuard != null && "video".equals(draft.modality())) {
            accessGuard.requireVideoGenerationAllowed(draft.projectId(), userId);
        }
    }

    private void requireTier(String userId, ComposerModelPolicy.ResolvedModel model) {
        if (!subscriptions.canAccessModel(userId, model.minModelTier())) {
            throw new ComposerProblem(HttpStatus.UNPROCESSABLE_ENTITY, "model_unavailable",
                    "当前订阅等级无法使用所选模型。", false);
        }
    }

    private static void requireSameFingerprint(String existing, String current) {
        if (!existing.equals(current)) throw conflict("clientRequestId 已用于另一份草稿。");
    }

    private static void requireSameSubmission(ComposerSubmission existing, String quoteId, String fingerprint) {
        if (!existing.quoteId().equals(quoteId) || !existing.draftFingerprint().equals(fingerprint)) {
            throw conflict("clientRequestId 已用于另一份提交。" );
        }
    }

    public void processClaimed(ComposerSubmission submission) {
        try {
            processStored(submission);
        } catch (ApiProblem exception) {
            failRecoveredSubmission(submission, exception.code(), exception.getMessage());
        } catch (IllegalStateException exception) {
            failRecoveredSubmission(submission, "persisted_submission_invalid", "持久化的 Composer 提交无法恢复。");
        } catch (Exception exception) {
            failRecoveredSubmission(submission, "persisted_submission_invalid", "持久化的 Composer 提交无法恢复。");
        }
    }

    private void failRecoveredSubmission(ComposerSubmission submission, String code, String message) {
        completeFailure(submission, code,
                message == null || message.isBlank() ? "持久化的 Composer 提交无法恢复。" : message);
    }

    private ComposerSubmissionResponseDTO processStored(ComposerSubmission submission) {
        ComposerSubmission current = submissions.findById(submission.submissionId(), submission.userId())
                .orElse(submission);
        if (ComposerSubmissionTerminalWriter.isTerminal(current.status())) return payloads.submission(current);
        if (!"running".equals(current.status()) || current.attemptCount() != submission.attemptCount()) {
            return payloads.submission(current);
        }
        if (submission.attemptCount() > 1) {
            return completeFailure(submission, "provider_outcome_unknown",
                    "外部生成结果无法确认，已停止重放并退还积分。");
        }
        ComposerDraft draft = drafts.mapJson(submission.draftJson());
        // reclaim/续跑路径：属主是 submission.userId，不是当前操作者。
        ComposerModelPolicy.ResolvedModel model = models.resolve(draft,
                byokConfiguredPlatforms(submission.userId()), byokPlatforms(submission.userId()));
        ComposerQuote quote = quotes.findById(submission.quoteId(), submission.userId())
                .orElseThrow(() -> new IllegalStateException("composer quote missing"));
        return processSubmission(submission, draft, model, quote);
    }

    private ComposerSubmissionResponseDTO processSubmission(
            ComposerSubmission queued,
            ComposerDraft draft,
            ComposerModelPolicy.ResolvedModel model,
            ComposerQuote quote
    ) {
        ComposerSubmission current = queued;
        if (ComposerSubmissionTerminalWriter.isTerminal(current.status())) return payloads.submission(current);
        ComposerSubmission running = "running".equals(current.status())
                ? current
                : ComposerSubmissionTerminalWriter.state(current, "running", quote.estimatedCredits(), 10, null, null, null);
        if (!"running".equals(current.status())) persist(running);
        if (!"text".equals(draft.modality())) {
            if ("video".equals(draft.modality())) return processVideoSubmission(running, draft, model);
            return processMediaSubmission(running, draft, model);
        }
        TextGenerationPort.ChatResult generated;
        try {
            generated = textProvider.chat(
                    running.userId(), model.id(), drafts.meaningfulText(draft), List.of(Map.of(
                            "role", "system", "content", systemInstruction(draft.operation(), draft.parameters()))),
                    draft.operation());
            String markdown = generated.text() == null ? "" : generated.text().trim();
            if (markdown.isBlank()) {
                throw new TextGenerationPort.ProviderException(
                        "provider_empty_response", "文本服务返回了空结果。", false);
            }
        } catch (TextGenerationPort.ProviderException exception) {
            return completeFailure(running,
                    exception.retryable() ? "provider_outcome_unknown" : exception.code(),
                    exception.retryable() ? "外部生成结果无法确认，已停止重放并退还积分。" : exception.getMessage());
        } catch (Exception exception) {
            return completeFailure(running, "provider_outcome_unknown",
                    "外部生成结果无法确认，已停止重放并退还积分。");
        }
        String markdown = generated.text().trim();
        List<Map<String, Object>> linked = draft.references().stream()
                .filter(reference -> reference.referenceId() != null && reference.referenceId().startsWith("autolink:"))
                .map(reference -> Map.<String, Object>of(
                        "referenceId", reference.referenceId(),
                        "sourceNodeId", reference.sourceNodeId(),
                        "sourceNodeKind", reference.sourceNodeKind(),
                        "slot", reference.slot(),
                        "ordinal", reference.ordinal()
                ))
                .toList();
        return terminals.succeed(running, markdown, linked);
    }

    /** Modalities the unified Composer boundary can actually run today. */
    private boolean supportsModality(String modality) {
        if ("text".equals(modality)) return true;
        if ("video".equals(modality)) return video != null;
        return media != null && media.supports(modality);
    }

    /**
     * 视频模态不进 media.generate：在租约内创建 generation 任务后提交保持 running
     * （task_id 记录任务号，worker 对带 task_id 的 running 行不再 reclaim/重派），
     * 终态由 {@link ComposerSubmissionFinalizer} 回调推进。
     */
    private ComposerSubmissionResponseDTO processVideoSubmission(
            ComposerSubmission running,
            ComposerDraft draft,
            ComposerModelPolicy.ResolvedModel model
    ) {
        ComposerVideoTaskBridge.Deferral deferral =
                video.defer(running, draft, model.id(), drafts.meaningfulText(draft));
        if (deferral.failed()) {
            return completeFailure(running, deferral.failureCode(), deferral.failureMessage());
        }
        if (deferral.reused()) {
            // 复用命中：产物已登记并链接到本提交，没有 provider 花费 → 本次预留退还而非结算，
            // 提交直接终态（不会再有任何任务终态回调）。
            return terminals.succeedReused(running, Map.of("assetIds", List.of(deferral.reusedAssetId())));
        }
        ComposerSubmission bridged = withTaskId(
                ComposerSubmissionTerminalWriter.state(running, "running", running.reservedCredits(), 20, null, null, null), deferral.taskId());
        persist(bridged);
        return payloads.submission(bridged);
    }

    private static ComposerSubmission withTaskId(ComposerSubmission value, String taskId) {
        return new ComposerSubmission(value.submissionId(), value.userId(), value.clientRequestId(), value.quoteId(),
                value.draftFingerprint(), value.draftJson(), value.status(), value.modality(), taskId,
                value.reservedCredits(), value.progress(), value.attemptCount(), value.resultJson(),
                value.errorCode(), value.errorMessage(), value.createdAt(), value.updatedAt());
    }

    private ComposerSubmissionResponseDTO processMediaSubmission(
            ComposerSubmission running,
            ComposerDraft draft,
            ComposerModelPolicy.ResolvedModel model
    ) {
        ComposerMediaGenerator.Outcome outcome = media.generate(running, draft, model.id(),
                drafts.meaningfulText(draft),
                model.userScoped() ? "user:" + running.userId() : "platform");
        if (outcome.failed()) {
            return completeFailure(running, outcome.failureCode(), outcome.failureMessage());
        }
        return completeSuccess(running, Map.of("assetIds", outcome.assetIds()));
    }

    /** 视频桥接终态入口（{@link ComposerSubmissionFinalizer} 回调），走同一终态写入器。 */
    ComposerSubmissionResponseDTO completeSuccess(ComposerSubmission running, Map<String, Object> result) {
        return terminals.succeed(running, result);
    }

    ComposerSubmissionResponseDTO completeFailure(ComposerSubmission running, String code, String message) {
        return terminals.fail(running, code, message);
    }

    private void persist(ComposerSubmission submission) {
        if (submissions.update(submission) != 1) {
            throw new IllegalStateException("composer submission state was not persisted");
        }
    }

    private static String systemInstruction(String operation, Map<String, Object> parameters) {
        String target = String.valueOf(parameters.getOrDefault("targetLanguage", "简体中文"));
        return switch (operation) {
            case "translate" -> "将用户内容翻译为" + target + "，保留 Markdown 结构，只输出译文。";
            case "polish" -> "润色用户内容，保留原意与 Markdown 结构，只输出润色后的正文。";
            case "rewrite" -> "重写用户内容，提升可读性并保留 Markdown 结构，只输出重写后的正文。";
            default -> "根据用户要求生成可直接使用的 Markdown 正文，不要解释过程。";
        };
    }

    private static String id(String prefix) {
        return prefix + "_" + UUID.randomUUID().toString().replace("-", "");
    }

    private static ComposerProblem invalid(String message) {
        return new ComposerProblem(HttpStatus.BAD_REQUEST, "invalid_draft", message, false);
    }

    private static ComposerProblem mismatch(String message) {
        return new ComposerProblem(HttpStatus.CONFLICT, "quote_mismatch", message, false);
    }

    private static ComposerProblem conflict(String message) {
        return new ComposerProblem(HttpStatus.CONFLICT, "idempotency_conflict", message, false);
    }

    private static ComposerProblem insufficient(int required, int balance) {
        return new ComposerProblem(HttpStatus.PAYMENT_REQUIRED, "insufficient_credits",
                "需要 " + required + " 积分，当前余额 " + balance + "。", false);
    }

    private static ComposerProblem notFound() {
        return new ComposerProblem(HttpStatus.NOT_FOUND, "submission_not_found", "提交不存在。", false);
    }
}
