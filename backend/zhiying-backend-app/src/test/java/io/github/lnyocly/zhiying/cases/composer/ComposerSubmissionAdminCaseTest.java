package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionAdminDetailResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionAdminPageResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** P3 gap 6: admin composer-submission audit reads cross-user and paginates. */
class ComposerSubmissionAdminCaseTest {

    private static ComposerSubmission submission(String id, String userId, String status) {
        return new ComposerSubmission(id, userId, "req_1", "quote_1", "fp_1", "{\"draft\":true}",
                status, "video", "task_1", 12, 40, 2, "{\"assetIds\":[\"a1\"]}",
                "PROVIDER_ERROR", "boom", Instant.parse("2026-10-17T06:00:00Z"),
                Instant.parse("2026-10-17T06:05:00Z"));
    }

    @Test
    void listsCrossUserPageAndFilters() {
        ComposerSubmissionRepository repository = mock(ComposerSubmissionRepository.class);
        when(repository.listForAdmin("failed", "video", "u2", 10, 10))
                .thenReturn(List.of(submission("sub_2", "u2", "failed")));
        when(repository.countForAdmin("failed", "video", "u2")).thenReturn(11L);
        IComposerSubmissionAdminCase adminCase = new ComposerSubmissionAdminCaseImpl(repository);

        ComposerSubmissionAdminPageResponseDTO page =
                adminCase.list(" failed ", "video", "u2", 2, 10);

        assertEquals(2, page.page());
        assertEquals(10, page.size());
        assertEquals(11L, page.total());
        assertEquals("sub_2", page.items().get(0).submissionId());
        assertEquals(12, page.items().get(0).reservedCredits());
        assertEquals("PROVIDER_ERROR", page.items().get(0).errorCode());
        verify(repository).listForAdmin("failed", "video", "u2", 10, 10);
    }

    @Test
    void blankFiltersMeanAllAndPageSizeIsBounded() {
        ComposerSubmissionRepository repository = mock(ComposerSubmissionRepository.class);
        when(repository.listForAdmin(null, null, null, 100, 0)).thenReturn(List.of());
        when(repository.countForAdmin(null, null, null)).thenReturn(0L);
        IComposerSubmissionAdminCase adminCase = new ComposerSubmissionAdminCaseImpl(repository);

        ComposerSubmissionAdminPageResponseDTO page = adminCase.list(" ", "", null, 0, 500);

        assertEquals(1, page.page());
        assertEquals(100, page.size());
        verify(repository).listForAdmin(null, null, null, 100, 0);
    }

    @Test
    void detailReturnsAuditPayloads() {
        ComposerSubmissionRepository repository = mock(ComposerSubmissionRepository.class);
        when(repository.findByIdForAdmin("sub_1")).thenReturn(Optional.of(submission("sub_1", "u1", "failed")));
        IComposerSubmissionAdminCase adminCase = new ComposerSubmissionAdminCaseImpl(repository);

        ComposerSubmissionAdminDetailResponseDTO detail = adminCase.detail(" sub_1 ");

        assertEquals("sub_1", detail.submissionId());
        assertEquals("{\"draft\":true}", detail.draftJson());
        assertEquals("{\"assetIds\":[\"a1\"]}", detail.resultJson());
        assertEquals(2, detail.attemptCount());
        assertEquals("boom", detail.errorMessage());
    }

    @Test
    void detailMissingSubmissionIs404() {
        ComposerSubmissionRepository repository = mock(ComposerSubmissionRepository.class);
        when(repository.findByIdForAdmin("sub_x")).thenReturn(Optional.empty());
        IComposerSubmissionAdminCase adminCase = new ComposerSubmissionAdminCaseImpl(repository);

        ApiProblem problem = assertThrows(ApiProblem.class, () -> adminCase.detail("sub_x"));

        assertEquals("COMPOSER_SUBMISSION_NOT_FOUND", problem.code());
        assertTrue(problem.getMessage().contains("sub_x"));
        verify(repository).findByIdForAdmin("sub_x");
        verify(repository, org.mockito.Mockito.never()).listForAdmin(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), anyInt(), anyInt());
    }

    @Test
    void extremePageNumberDoesNotOverflowIntoNegativeOffset() {
        ComposerSubmissionRepository repository = mock(ComposerSubmissionRepository.class);
        when(repository.countForAdmin(null, null, null)).thenReturn(7L);
        IComposerSubmissionAdminCase adminCase = new ComposerSubmissionAdminCaseImpl(repository);

        ComposerSubmissionAdminPageResponseDTO page = adminCase.list(null, null, null, Integer.MAX_VALUE, 20);

        assertTrue(page.items().isEmpty());
        assertEquals(7L, page.total());
        verify(repository, org.mockito.Mockito.never()).listForAdmin(
                org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.any(), anyInt(), anyInt());
    }
}
