package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionAdminDetailResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionAdminPageResponseDTO;

/**
 * Admin audit surface over composer submissions (P3 gap 6): the recorded
 * quote/submit/result lifecycle is otherwise only readable by its owner.
 */
public interface IComposerSubmissionAdminCase {

    /** Cross-user page, newest first; blank filters mean "all". */
    ComposerSubmissionAdminPageResponseDTO list(String status, String modality, String userId,
                                                int page, int pageSize);

    /** One submission with draft/result payloads; 404 when the id does not exist. */
    ComposerSubmissionAdminDetailResponseDTO detail(String submissionId);
}
