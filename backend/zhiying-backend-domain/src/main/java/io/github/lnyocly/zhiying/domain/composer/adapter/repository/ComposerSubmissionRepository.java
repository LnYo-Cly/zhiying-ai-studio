package io.github.lnyocly.zhiying.domain.composer.adapter.repository;

import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;

import java.util.Optional;

public interface ComposerSubmissionRepository {
    Optional<ComposerSubmission> findById(String submissionId, String userId);

    Optional<ComposerSubmission> findByClientRequestId(String userId, String clientRequestId);

    boolean insertIfAbsent(ComposerSubmission submission);

    void update(ComposerSubmission submission);
}
