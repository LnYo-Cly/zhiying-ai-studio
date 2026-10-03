package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Composer 提交的唯一终态写入器：succeeded / failed / cancelled 的 CAS 落库与
 * 积分结算/退款都在这里，worker 恢复、同步路径与视频桥接 finalizer 共用同一语义。
 * 由 {@link ComposerGenerationCaseImpl} 内部构造（与 Draft/Payload mapper 同模式）。
 */
final class ComposerSubmissionTerminalWriter {
    private final ComposerSubmissionRepository submissions;
    private final CreditCaseImpl credits;
    private final ComposerDraftMapper drafts;
    private final ComposerPayloadMapper payloads;
    private final TransactionTemplate transactions;

    ComposerSubmissionTerminalWriter(ComposerSubmissionRepository submissions, CreditCaseImpl credits,
                                     ComposerDraftMapper drafts, ComposerPayloadMapper payloads,
                                     PlatformTransactionManager transactionManager) {
        this.submissions = submissions;
        this.credits = credits;
        this.drafts = drafts;
        this.payloads = payloads;
        this.transactions = transactionManager == null ? null : new TransactionTemplate(transactionManager);
    }

    ComposerSubmissionResponseDTO succeed(ComposerSubmission running, Map<String, Object> result) {
        return inTransaction(() -> {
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

    ComposerSubmissionResponseDTO succeed(ComposerSubmission running, String markdown,
                                          List<Map<String, Object>> linkedReferences) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("markdown", markdown);
        if (linkedReferences != null && !linkedReferences.isEmpty()) {
            result.put("linkedReferences", linkedReferences);
        }
        return succeed(running, result);
    }

    /**
     * 复用命中的成功收尾：产物来自既有任务，本次没有 provider 花费，预留全额退还而非结算。
     * 终态 CAS 与 {@link #succeed} 同一路径，保证与 worker/回调路径不重复结算。
     */
    ComposerSubmissionResponseDTO succeedReused(ComposerSubmission running, Map<String, Object> result) {
        return inTransaction(() -> {
            ComposerSubmission current = submissions.findById(running.submissionId(), running.userId()).orElse(running);
            if (isTerminal(current.status())) return payloads.submission(current);
            ComposerSubmission succeeded = state(current, "succeeded", current.reservedCredits(), 100,
                    drafts.writeJson(result), null, null);
            if (submissions.updateClaimedTerminal(succeeded, running.attemptCount()) != 1) {
                return payloads.submission(submissions.findById(current.submissionId(), current.userId()).orElse(current));
            }
            if (current.reservedCredits() > 0) {
                credits.refund(current.userId(), current.reservedCredits(), "composer_refund", current.submissionId());
            }
            return payloads.submission(succeeded);
        });
    }

    ComposerSubmissionResponseDTO fail(ComposerSubmission running, String code, String message) {
        return inTransaction(() -> {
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

    ComposerSubmissionResponseDTO cancel(ComposerSubmission current) {
        return inTransaction(() -> {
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

    private <T> T inTransaction(Supplier<T> action) {
        return transactions == null ? action.get() : transactions.execute(status -> action.get());
    }

    static boolean isTerminal(String status) {
        return "succeeded".equals(status) || "failed".equals(status) || "cancelled".equals(status);
    }

    /** 提交行状态拷贝构造（保留 submissionId/attemptCount 等，替换状态字段）。 */
    static ComposerSubmission state(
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
}
