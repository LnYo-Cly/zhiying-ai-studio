package io.github.lnyocly.zhiying.infrastructure.composer.adapter.repository;

import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.infrastructure.composer.dao.IComposerSubmissionDao;
import io.github.lnyocly.zhiying.infrastructure.composer.dao.po.ComposerSubmissionPO;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public class ComposerSubmissionRepositoryAdapter implements ComposerSubmissionRepository {
    private final IComposerSubmissionDao dao;

    public ComposerSubmissionRepositoryAdapter(IComposerSubmissionDao dao) {
        this.dao = dao;
    }

    @Override
    public Optional<ComposerSubmission> findById(String submissionId, String userId) {
        return Optional.ofNullable(dao.findById(submissionId, userId)).map(ComposerSubmissionRepositoryAdapter::toDomain);
    }

    @Override
    public Optional<ComposerSubmission> findByClientRequestId(String userId, String clientRequestId) {
        return Optional.ofNullable(dao.findByClientRequestId(userId, clientRequestId))
                .map(ComposerSubmissionRepositoryAdapter::toDomain);
    }

    @Override
    public Optional<ComposerSubmission> findByIdForWorker(String submissionId) {
        return Optional.ofNullable(dao.findByIdForWorker(submissionId))
                .map(ComposerSubmissionRepositoryAdapter::toDomain);
    }

    @Override
    public boolean insertIfAbsent(ComposerSubmission submission) {
        return dao.insertIfAbsent(toPo(submission)) == 1;
    }

    @Override
    public int update(ComposerSubmission submission) {
        return dao.update(toPo(submission));
    }

    @Override
    public int updateTerminalIfActive(ComposerSubmission submission) {
        return dao.updateTerminalIfActive(toPo(submission));
    }

    @Override
    public int updateClaimedTerminal(ComposerSubmission submission, int expectedAttemptCount) {
        return dao.updateClaimedTerminal(toPo(submission), expectedAttemptCount);
    }

    @Override
    public List<ComposerSubmission> findRunnable(Instant now, int limit) {
        return dao.findRunnable(now, Math.max(1, Math.min(limit, 100))).stream()
                .map(ComposerSubmissionRepositoryAdapter::toDomain).toList();
    }

    @Override
    public Optional<ComposerSubmission> claim(String submissionId, String leaseOwner,
                                              Instant leaseUntil, Instant now) {
        ComposerSubmissionPO candidate = dao.findByIdForWorker(submissionId);
        if (candidate == null || dao.claim(submissionId, leaseOwner, leaseUntil, now) != 1) {
            return Optional.empty();
        }
        ComposerSubmissionPO claimed = dao.findByIdForWorker(submissionId);
        if (claimed == null) return Optional.empty();
        // Read the CAS result: attempt 1 is the only first-dispatch fence; later claims fail closed.
        return Optional.of(toDomain(claimed));
    }

    @Override
    public int reclaimExpired(Instant now) {
        return dao.reclaimExpired(now);
    }

    @Override
    public int requeue(String submissionId, Instant nextAttemptAt, Instant now) {
        return dao.requeue(submissionId, nextAttemptAt, now);
    }

    @Override
    public Optional<ComposerSubmission> findActiveByShot(String projectId, String nodeId) {
        return Optional.ofNullable(dao.findActiveByShot(projectId, nodeId))
                .map(ComposerSubmissionRepositoryAdapter::toDomain);
    }

    @Override
    public int countActiveByProject(String projectId) {
        return dao.countActiveByProject(projectId);
    }

    @Override
    public List<ComposerSubmission> listSucceededByShot(String projectId, String nodeId, int limit) {
        return dao.listSucceededByShot(projectId, nodeId, Math.max(1, Math.min(limit, 100))).stream()
                .map(ComposerSubmissionRepositoryAdapter::toDomain).toList();
    }

    @Override
    public List<ComposerSubmission> listForAdmin(String status, String modality, String userId,
                                                 int limit, int offset) {
        return dao.listForAdmin(status, modality, userId,
                        Math.max(1, Math.min(limit, 200)), Math.max(0, offset)).stream()
                .map(ComposerSubmissionRepositoryAdapter::toDomain).toList();
    }

    @Override
    public long countForAdmin(String status, String modality, String userId) {
        return dao.countForAdmin(status, modality, userId);
    }

    @Override
    public Optional<ComposerSubmission> findByIdForAdmin(String submissionId) {
        return Optional.ofNullable(dao.findByIdForAdmin(submissionId))
                .map(ComposerSubmissionRepositoryAdapter::toDomain);
    }

    private static ComposerSubmission toDomain(ComposerSubmissionPO po) {
        return new ComposerSubmission(po.getSubmissionId(), po.getUserId(), po.getClientRequestId(), po.getQuoteId(),
                po.getDraftFingerprint(), po.getDraftJson(), po.getStatus(), po.getModality(), po.getTaskId(),
                po.getReservedCredits(), po.getProgress(), po.getAttemptCount(), po.getResultJson(), po.getErrorCode(), po.getErrorMessage(),
                po.getCreatedAt(), po.getUpdatedAt());
    }

    private static ComposerSubmissionPO toPo(ComposerSubmission value) {
        ComposerSubmissionPO po = new ComposerSubmissionPO();
        po.setSubmissionId(value.submissionId()); po.setUserId(value.userId());
        po.setClientRequestId(value.clientRequestId()); po.setQuoteId(value.quoteId());
        po.setDraftFingerprint(value.draftFingerprint()); po.setDraftJson(value.draftJson());
        po.setStatus(value.status()); po.setModality(value.modality()); po.setTaskId(value.taskId());
        po.setReservedCredits(value.reservedCredits()); po.setProgress(value.progress()); po.setAttemptCount(value.attemptCount()); po.setResultJson(value.resultJson());
        po.setErrorCode(value.errorCode()); po.setErrorMessage(value.errorMessage());
        po.setCreatedAt(value.createdAt()); po.setUpdatedAt(value.updatedAt());
        return po;
    }
}
