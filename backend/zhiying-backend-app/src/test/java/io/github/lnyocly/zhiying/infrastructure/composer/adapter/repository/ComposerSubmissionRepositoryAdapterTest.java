package io.github.lnyocly.zhiying.infrastructure.composer.adapter.repository;

import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.infrastructure.composer.dao.IComposerSubmissionDao;
import io.github.lnyocly.zhiying.infrastructure.composer.dao.po.ComposerSubmissionPO;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ComposerSubmissionRepositoryAdapterTest {
    @Test
    void claimReturnsThePostDispatchAttempt() {
        IComposerSubmissionDao dao = mock(IComposerSubmissionDao.class);
        ComposerSubmissionPO queued = submission("queued", 0);
        ComposerSubmissionPO running = submission("running", 1);
        when(dao.findByIdForWorker("sub-1")).thenReturn(queued, running);
        when(dao.claim(eq("sub-1"), any(), any(), any())).thenReturn(1);

        ComposerSubmission claimed = new ComposerSubmissionRepositoryAdapter(dao)
                .claim("sub-1", "worker-1", Instant.now().plusSeconds(60), Instant.now())
                .orElseThrow();

        assertEquals(1, claimed.attemptCount());
        verify(dao, org.mockito.Mockito.times(2)).findByIdForWorker("sub-1");
    }

    private static ComposerSubmissionPO submission(String status, int attemptCount) {
        ComposerSubmissionPO value = new ComposerSubmissionPO();
        value.setSubmissionId("sub-1");
        value.setUserId("user-1");
        value.setClientRequestId("request-1");
        value.setQuoteId("quote-1");
        value.setDraftFingerprint("fingerprint");
        value.setDraftJson("{}");
        value.setStatus(status);
        value.setModality("text");
        value.setReservedCredits(1);
        value.setProgress(0);
        value.setAttemptCount(attemptCount);
        value.setResultJson("{}");
        value.setCreatedAt(Instant.now());
        value.setUpdatedAt(Instant.now());
        return value;
    }
}
