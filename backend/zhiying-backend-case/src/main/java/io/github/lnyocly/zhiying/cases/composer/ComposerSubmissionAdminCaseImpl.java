package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionAdminDetailResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionAdminPageResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class ComposerSubmissionAdminCaseImpl implements IComposerSubmissionAdminCase {

    private static final int MAX_PAGE_SIZE = 100;

    private final ComposerSubmissionRepository submissions;

    public ComposerSubmissionAdminCaseImpl(ComposerSubmissionRepository submissions) {
        this.submissions = submissions;
    }

    @Override
    public ComposerSubmissionAdminPageResponseDTO list(String status, String modality, String userId,
                                                       int page, int pageSize) {
        int size = pageSize <= 0 ? 20 : Math.min(pageSize, MAX_PAGE_SIZE);
        int current = page <= 0 ? 1 : page;
        int offset = (current - 1) * size;
        List<ComposerSubmissionAdminPageResponseDTO.ComposerSubmissionAdminItemDTO> items = submissions
                .listForAdmin(blankToNull(status), blankToNull(modality), blankToNull(userId), size, offset)
                .stream().map(this::toItem).toList();
        long total = submissions.countForAdmin(blankToNull(status), blankToNull(modality), blankToNull(userId));
        return new ComposerSubmissionAdminPageResponseDTO(items, total, current, size);
    }

    @Override
    public ComposerSubmissionAdminDetailResponseDTO detail(String submissionId) {
        if (submissionId == null || submissionId.isBlank()) {
            throw problem(null);
        }
        ComposerSubmission submission = submissions.findByIdForAdmin(submissionId.strip())
                .orElseThrow(() -> problem(submissionId));
        return new ComposerSubmissionAdminDetailResponseDTO(
                submission.submissionId(), submission.userId(), submission.clientRequestId(),
                submission.quoteId(), submission.draftFingerprint(), submission.draftJson(),
                submission.status(), submission.modality(), submission.taskId(),
                submission.reservedCredits(), submission.progress(), submission.attemptCount(),
                submission.resultJson(), submission.errorCode(), submission.errorMessage(),
                submission.createdAt(), submission.updatedAt());
    }

    private ComposerSubmissionAdminPageResponseDTO.ComposerSubmissionAdminItemDTO toItem(
            ComposerSubmission submission) {
        return new ComposerSubmissionAdminPageResponseDTO.ComposerSubmissionAdminItemDTO(
                submission.submissionId(), submission.userId(), submission.status(), submission.modality(),
                submission.taskId(), submission.reservedCredits(), submission.progress(),
                submission.attemptCount(), submission.errorCode(), submission.errorMessage(),
                submission.createdAt(), submission.updatedAt());
    }

    private static ApiProblem problem(String submissionId) {
        return new ApiProblem(HttpStatus.NOT_FOUND, "COMPOSER_SUBMISSION_NOT_FOUND",
                "composer submission not found: " + submissionId, false);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }
}
