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
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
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
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

@Service
public class ComposerGenerationCaseImpl implements IComposerGenerationCase {
    private final CurrentUserPort currentUser;
    private final ProjectRepository projects;
    private final ComposerQuoteRepository quotes;
    private final ComposerSubmissionRepository submissions;
    private final CreditCaseImpl credits;
    private final SubscriptionCaseImpl subscriptions;
    private final TextGenerationPort textProvider;
    private final ComposerMediaGenerator media;
    private final ComposerDraftMapper drafts;
    private final ComposerModelPolicy models;
    private final ComposerPayloadMapper payloads;
    private final TransactionTemplate terminalTransactions;
    private final long quoteTtlSeconds;
    private final boolean asyncEnabled;

    @Autowired
    public ComposerGenerationCaseImpl(
            CurrentUserPort currentUser,
            ProjectRepository projects,
            ComposerQuoteRepository quotes,
            ComposerSubmissionRepository submissions,
            CreditCaseImpl credits,
            SubscriptionCaseImpl subscriptions,
            ModelCatalogRepository modelCatalog,
            @Qualifier("specAiTextGenerationPort") TextGenerationPort textProvider,
            ComposerMediaGenerator media,
            ObjectMapper objectMapper,
            PlatformTransactionManager transactionManager,
            @Value("${zhiying.composer.quote-ttl-seconds:300}") long quoteTtlSeconds,
            @Value("${zhiying.composer.async:true}") boolean asyncEnabled
    ) {
        this.currentUser = currentUser;
        this.projects = projects;
        this.quotes = quotes;
        this.submissions = submissions;
        this.credits = credits;
        this.subscriptions = subscriptions;
        this.textProvider = textProvider;
        this.media = media;
        this.drafts = new ComposerDraftMapper(objectMapper);
        this.models = new ComposerModelPolicy(modelCatalog, textProvider, objectMapper);
        this.payloads = new ComposerPayloadMapper(objectMapper);
        this.terminalTransactions = transactionManager == null ? null : new TransactionTemplate(transactionManager);
        this.quoteTtlSeconds = Math.max(30, quoteTtlSeconds);
        this.asyncEnabled = asyncEnabled;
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
            TextGenerationPort textProvider,
            ComposerMediaGenerator media,
            ObjectMapper objectMapper,
            long quoteTtlSeconds,
            boolean asyncEnabled
    ) {
        this(currentUser, projects, quotes, submissions, credits, subscriptions, modelCatalog,
                textProvider, media, objectMapper, null, quoteTtlSeconds, asyncEnabled);
    }

    @Override
    public List<ModelCatalogItemResponseDTO> listModels(String modality) {
        return models.list(modality);
    }

    @Override
    @Transactional
    public ComposerQuoteResponseDTO quote(ComposerDraftRequestDTO request) {
        String userId = currentUser.userId();
        ComposerDraft draft = drafts.map(request);
        requireOwnedProject(draft.projectId(), userId);
        ComposerReferenceSupport.validateReferences(draft);
        List<io.github.lnyocly.zhiying.domain.composer.model.ComposerReference> linked =
                ComposerReferenceSupport.autoLinkReferences(draft);
        draft = ComposerReferenceSupport.withLinkedReferences(draft, linked);
        draft = ComposerReferenceSupport.withEnhancedPrompt(draft);
        ComposerModelPolicy.ResolvedModel model = models.resolve(draft);
        requireTier(userId, model);

        String fingerprint = drafts.fingerprint(draft);
        Instant now = Instant.now();
        ComposerQuote existing = quotes.findByClientRequestId(userId, draft.clientRequestId()).orElse(null);
        if (existing != null) {
            requireSameFingerprint(existing.draftFingerprint(), fingerprint);
            if (existing.expiresAt().isAfter(now)) return payloads.quote(existing);
        }

        int balance = credits.balance(userId);
        if (balance < model.creditCost()) throw insufficient(model.creditCost(), balance);
        List<String> warnings = new ArrayList<>();
        if (!supportsModality(draft.modality())) warnings.add("media_submission_not_supported");
        if (ComposerReferenceSupport.autoValidate(draft)) warnings.add("assets_validated");
        if (!linked.isEmpty()) warnings.add("autolinked:" + linked.size());

        ComposerQuote quote = new ComposerQuote(
                existing == null ? id("quo") : existing.quoteId(), userId, draft.clientRequestId(), fingerprint,
                drafts.writeJson(draft), draft.projectId(), draft.nodeId(), model.id(), draft.modality(),
                draft.operation(), model.creditCost(), balance, now.plusSeconds(quoteTtlSeconds),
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

        ComposerModelPolicy.ResolvedModel model = models.resolve(draft);
        requireTier(userId, model);
        ComposerQuote quote = quotes.findById(request.quoteId(), userId)
                .orElseThrow(() -> mismatch("报价不存在或不属于当前用户。"));
        Instant now = Instant.now();
        if (!quote.expiresAt().isAfter(now)) {
            throw new ComposerProblem(HttpStatus.CONFLICT, "quote_expired", "报价已过期，请重新获取。", true);
        }
        if (!quote.draftFingerprint().equals(fingerprint)
                || !quote.modelId().equals(model.id())
                || !quote.modality().equals(draft.modality())
                || !quote.operation().equals(draft.operation())
                || !quote.clientRequestId().equals(draft.clientRequestId())) {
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

        if (!credits.tryFreeze(userId, quote.estimatedCredits(), "composer_freeze", queued.submissionId())) {
            throw insufficient(quote.estimatedCredits(), credits.balance(userId));
        }
        ComposerSubmission reserved = state(queued, "queued", quote.estimatedCredits(), 0, null, null, null);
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
        return submissions.findById(submissionId, currentUser.userId())
                .map(payloads::submission)
                .orElseThrow(ComposerGenerationCaseImpl::notFound);
    }

    @Override
    @Transactional
    public ComposerSubmissionResponseDTO cancel(String submissionId) {
        if (submissionId == null || submissionId.isBlank()) throw notFound();
        ComposerSubmission current = submissions.findById(submissionId, currentUser.userId())
                .orElseThrow(ComposerGenerationCaseImpl::notFound);
        if (isTerminal(current.status())) return payloads.submission(current);
        return completeCancelled(current);
    }

    private void requireOwnedProject(String projectId, String userId) {
        if (projects.findOwned(projectId, userId) == null) {
            throw invalid("项目不存在或无权访问。");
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
        if (isTerminal(current.status())) return payloads.submission(current);
        if (!"running".equals(current.status()) || current.attemptCount() != submission.attemptCount()) {
            return payloads.submission(current);
        }
        if (submission.attemptCount() > 1) {
            return completeFailure(submission, "provider_outcome_unknown",
                    "外部生成结果无法确认，已停止重放并退还积分。");
        }
        ComposerDraft draft = drafts.mapJson(submission.draftJson());
        ComposerModelPolicy.ResolvedModel model = models.resolve(draft);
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
        if (isTerminal(current.status())) return payloads.submission(current);
        ComposerSubmission running = "running".equals(current.status())
                ? current
                : state(current, "running", quote.estimatedCredits(), 10, null, null, null);
        if (!"running".equals(current.status())) persist(running);
        if (!"text".equals(draft.modality())) {
            return processMediaSubmission(running, draft, model);
        }
        TextGenerationPort.ChatResult generated;
        try {
            generated = textProvider.chat(
                    model.id(), drafts.meaningfulText(draft), List.of(Map.of(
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
        return completeSuccess(running, markdown, linked);
    }

    /** Modalities the unified Composer boundary can actually run today. */
    private boolean supportsModality(String modality) {
        if ("text".equals(modality)) return true;
        return media != null && media.supports(modality);
    }

    private ComposerSubmissionResponseDTO processMediaSubmission(
            ComposerSubmission running,
            ComposerDraft draft,
            ComposerModelPolicy.ResolvedModel model
    ) {
        ComposerMediaGenerator.Outcome outcome =
                media.generate(running, draft, model.id(), drafts.meaningfulText(draft));
        if (outcome.failed()) {
            return completeFailure(running, outcome.failureCode(), outcome.failureMessage());
        }
        return completeSuccess(running, Map.of("assetIds", outcome.assetIds()));
    }

    private ComposerSubmissionResponseDTO completeSuccess(
            ComposerSubmission running,
            String markdown,
            List<Map<String, Object>> linkedReferences
    ) {
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("markdown", markdown);
        if (linkedReferences != null && !linkedReferences.isEmpty()) {
            result.put("linkedReferences", linkedReferences);
        }
        return completeSuccess(running, result);
    }

    /** Single terminal-success writer: persist the result payload, then settle credits. */
    private ComposerSubmissionResponseDTO completeSuccess(ComposerSubmission running, Map<String, Object> result) {
        return inTerminalTransaction(() -> {
            ComposerSubmission current = submissions.findById(running.submissionId(), running.userId()).orElse(running);
            if (isTerminal(current.status())) return payloads.submission(current);
            ComposerSubmission succeeded = state(current, "succeeded", current.reservedCredits(), 100,
                    drafts.writeJson(result), null, null);
            if (submissions.updateClaimedTerminal(succeeded, running.attemptCount()) != 1) {
                return payloads.submission(submissions.findById(current.submissionId(), current.userId()).orElse(current));
            }
            credits.settle(current.userId(), current.reservedCredits(), "composer_settle", current.submissionId());
            return payloads.submission(succeeded);
        });
    }

    private ComposerSubmissionResponseDTO completeSuccess(ComposerSubmission running, String markdown) {
        return completeSuccess(running, markdown, List.of());
    }

    private ComposerSubmissionResponseDTO completeFailure(ComposerSubmission running, String code, String message) {
        return inTerminalTransaction(() -> {
            ComposerSubmission current = submissions.findById(running.submissionId(), running.userId()).orElse(running);
            if (isTerminal(current.status())) return payloads.submission(current);
            ComposerSubmission failed = state(current, "failed", current.reservedCredits(), 0, "{}", code,
                    message == null || message.isBlank() ? "文本服务暂时不可用。" : message);
            if (submissions.updateClaimedTerminal(failed, running.attemptCount()) != 1) {
                return payloads.submission(submissions.findById(current.submissionId(), current.userId()).orElse(current));
            }
            if (current.reservedCredits() > 0) {
                credits.refund(current.userId(), current.reservedCredits(), "composer_refund", current.submissionId());
            }
            return payloads.submission(failed);
        });
    }

    private ComposerSubmissionResponseDTO completeCancelled(ComposerSubmission current) {
        return inTerminalTransaction(() -> {
            ComposerSubmission latest = submissions.findById(current.submissionId(), current.userId()).orElse(current);
            if (isTerminal(latest.status())) return payloads.submission(latest);
            ComposerSubmission cancelled = state(latest, "cancelled", latest.reservedCredits(), 0,
                    "{}", "cancelled", "已取消生成。");
            if (submissions.updateTerminalIfActive(cancelled) != 1) {
                return payloads.submission(submissions.findById(latest.submissionId(), latest.userId()).orElse(latest));
            }
            if (latest.reservedCredits() > 0) {
                credits.refund(latest.userId(), latest.reservedCredits(), "composer_refund", latest.submissionId());
            }
            return payloads.submission(cancelled);
        });
    }

    private <T> T inTerminalTransaction(Supplier<T> action) {
        return terminalTransactions == null ? action.get() : terminalTransactions.execute(status -> action.get());
    }

    private void persist(ComposerSubmission submission) {
        if (submissions.update(submission) != 1) {
            throw new IllegalStateException("composer submission state was not persisted");
        }
    }

    private static boolean isTerminal(String status) {
        return "succeeded".equals(status) || "failed".equals(status) || "cancelled".equals(status);
    }

    private static ComposerSubmission state(
            ComposerSubmission value,
            String status,
            int reserved,
            int progress,
            String resultJson,
            String errorCode,
            String errorMessage
    ) {
        return new ComposerSubmission(value.submissionId(), value.userId(), value.clientRequestId(), value.quoteId(),
                 value.draftFingerprint(), value.draftJson(), status, value.modality(), value.taskId(), reserved,
                 progress, value.attemptCount(), resultJson == null ? value.resultJson() : resultJson, errorCode, errorMessage,
                 value.createdAt(), Instant.now());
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
