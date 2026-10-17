package io.github.lnyocly.zhiying.trigger.http.composer;

import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionAdminDetailResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionAdminPageResponseDTO;
import io.github.lnyocly.zhiying.cases.composer.IComposerSubmissionAdminCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin audit over composer submissions (P3 gap 6). Auth is enforced on
 * /api/v1/admin/** by SaTokenSecurityConfig (admin/staff only).
 */
@RestController
@RequestMapping("/api/v1/admin/composer-submissions")
@RequiredArgsConstructor
public class ComposerSubmissionAdminController {

    private final IComposerSubmissionAdminCase adminCase;

    @GetMapping
    public ComposerSubmissionAdminPageResponseDTO list(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String modality,
            @RequestParam(required = false) String userId,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        return adminCase.list(status, modality, userId, page, pageSize);
    }

    @GetMapping("/{submissionId}")
    public ComposerSubmissionAdminDetailResponseDTO detail(@PathVariable String submissionId) {
        return adminCase.detail(submissionId);
    }
}
