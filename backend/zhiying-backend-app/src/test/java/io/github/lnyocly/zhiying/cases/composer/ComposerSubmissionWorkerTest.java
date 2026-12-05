package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ComposerSubmissionWorkerTest {

    @Test
    void tickProcessesClaimedBatchConcurrentlyOnVirtualThreadsBoundedByConcurrency() {
        ComposerSubmissionRepository repository = mock(ComposerSubmissionRepository.class);
        ComposerGenerationCaseImpl generation = mock(ComposerGenerationCaseImpl.class);
        List<ComposerSubmission> runnable = List.of(
                submission("sub_1"),
                submission("sub_2"),
                submission("sub_3"),
                submission("sub_4"),
                submission("sub_5"));
        when(repository.findRunnable(any(), anyInt())).thenReturn(runnable);
        when(repository.claim(anyString(), anyString(), any(), any())).thenAnswer(invocation -> {
            String id = invocation.getArgument(0);
            return Optional.of(submission(id));
        });

        CountDownLatch overlap = new CountDownLatch(2);
        AtomicInteger inFlight = new AtomicInteger();
        AtomicInteger maxInFlight = new AtomicInteger();
        AtomicBoolean sawVirtualThread = new AtomicBoolean();
        Set<String> processed = ConcurrentHashMap.newKeySet();

        doAnswer(invocation -> {
            ComposerSubmission sub = invocation.getArgument(0);
            if (Thread.currentThread().isVirtual()) {
                sawVirtualThread.set(true);
            }
            int active = inFlight.incrementAndGet();
            maxInFlight.accumulateAndGet(active, Math::max);
            overlap.countDown();
            try {
                overlap.await(2, TimeUnit.SECONDS);
                Thread.sleep(25);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } finally {
                processed.add(sub.submissionId());
                inFlight.decrementAndGet();
            }
            return null;
        }).when(generation).processClaimed(any());

        ComposerSubmissionWorker worker = new ComposerSubmissionWorker(repository, generation, 10, 2);
        worker.tick();

        assertTrue(sawVirtualThread.get(), "multi-item batch should execute on JDK 25 virtual threads");
        assertEquals(2, maxInFlight.get(), "concurrency cap must allow 2 parallel tasks without exceeding 2");
        assertEquals(Set.of("sub_1", "sub_2", "sub_3", "sub_4", "sub_5"), processed);
    }

    @Test
    void unexpectedFailureInOneSubmissionDoesNotAbortRemainingBatchItems() {
        ComposerSubmissionRepository repository = mock(ComposerSubmissionRepository.class);
        ComposerGenerationCaseImpl generation = mock(ComposerGenerationCaseImpl.class);
        List<ComposerSubmission> runnable = List.of(submission("sub_1"), submission("sub_2"), submission("sub_3"));
        when(repository.findRunnable(any(), anyInt())).thenReturn(runnable);
        when(repository.claim(anyString(), anyString(), any(), any())).thenAnswer(invocation ->
                Optional.of(submission(invocation.getArgument(0))));

        Set<String> succeeded = ConcurrentHashMap.newKeySet();
        doAnswer(invocation -> {
            ComposerSubmission sub = invocation.getArgument(0);
            if ("sub_1".equals(sub.submissionId())) {
                throw new RuntimeException("unexpected boom");
            }
            succeeded.add(sub.submissionId());
            return null;
        }).when(generation).processClaimed(any());

        new ComposerSubmissionWorker(repository, generation, 10, 4).tick();

        assertEquals(Set.of("sub_2", "sub_3"), succeeded);
    }

    private static ComposerSubmission submission(String id) {
        Instant now = Instant.now();
        return new ComposerSubmission(
                id, "u1", "cli_" + id, "quo_" + id, "fp_" + id, "{}",
                "running", "image", null, 1, 0, 1,
                null, null, null, now, now);
    }
}
