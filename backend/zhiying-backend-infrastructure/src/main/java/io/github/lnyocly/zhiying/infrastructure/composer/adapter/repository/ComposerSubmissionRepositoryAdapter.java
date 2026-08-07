package io.github.lnyocly.zhiying.infrastructure.composer.adapter.repository;

import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.infrastructure.composer.dao.IComposerSubmissionDao;
import io.github.lnyocly.zhiying.infrastructure.composer.dao.po.ComposerSubmissionPO;
import org.springframework.stereotype.Repository;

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
    public boolean insertIfAbsent(ComposerSubmission submission) {
        return dao.insertIfAbsent(toPo(submission)) == 1;
    }

    @Override
    public void update(ComposerSubmission submission) {
        dao.update(toPo(submission));
    }

    private static ComposerSubmission toDomain(ComposerSubmissionPO po) {
        return new ComposerSubmission(po.getSubmissionId(), po.getUserId(), po.getClientRequestId(), po.getQuoteId(),
                po.getDraftFingerprint(), po.getDraftJson(), po.getStatus(), po.getModality(), po.getTaskId(),
                po.getReservedCredits(), po.getProgress(), po.getResultJson(), po.getErrorCode(), po.getErrorMessage(),
                po.getCreatedAt(), po.getUpdatedAt());
    }

    private static ComposerSubmissionPO toPo(ComposerSubmission value) {
        ComposerSubmissionPO po = new ComposerSubmissionPO();
        po.setSubmissionId(value.submissionId()); po.setUserId(value.userId());
        po.setClientRequestId(value.clientRequestId()); po.setQuoteId(value.quoteId());
        po.setDraftFingerprint(value.draftFingerprint()); po.setDraftJson(value.draftJson());
        po.setStatus(value.status()); po.setModality(value.modality()); po.setTaskId(value.taskId());
        po.setReservedCredits(value.reservedCredits()); po.setProgress(value.progress()); po.setResultJson(value.resultJson());
        po.setErrorCode(value.errorCode()); po.setErrorMessage(value.errorMessage());
        po.setCreatedAt(value.createdAt()); po.setUpdatedAt(value.updatedAt());
        return po;
    }
}
