package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;

/** Durable dispatcher; the database row, not a JVM queue, is the recovery source. */
@Component
@ConditionalOnProperty(prefix = "zhiying.composer.worker", name = "enabled", havingValue = "true", matchIfMissing = true)
public class ComposerSubmissionWorker {

    private static final Logger log = LoggerFactory.getLogger(ComposerSubmissionWorker.class);
    static final int DEFAULT_BATCH_SIZE = 10;
    static final int DEFAULT_CONCURRENCY = 4;

    private final ComposerSubmissionRepository submissions;
    private final ComposerGenerationCaseImpl generation;
    private final String workerId = "composer-worker-" + UUID.randomUUID();
    private final int batchSize;
    private final int concurrency;

    public ComposerSubmissionWorker(ComposerSubmissionRepository submissions,
                                    ComposerGenerationCaseImpl generation) {
        this(submissions, generation, DEFAULT_BATCH_SIZE, DEFAULT_CONCURRENCY);
    }

    @Autowired
    public ComposerSubmissionWorker(
            ComposerSubmissionRepository submissions,
            ComposerGenerationCaseImpl generation,
            @Value("${zhiying.composer.worker.batch-size:10}") int batchSize,
            @Value("${zhiying.composer.worker.concurrency:4}") int concurrency
    ) {
        this.submissions = submissions;
        this.generation = generation;
        this.batchSize = Math.max(1, batchSize);
        this.concurrency = Math.max(1, concurrency);
    }

    @Scheduled(fixedDelayString = "${zhiying.composer.worker.interval-ms:1000}")
    public void tick() {
        Instant now = Instant.now();
        submissions.reclaimExpired(now);
        List<ComposerSubmission> claimed = new ArrayList<>();
        for (ComposerSubmission candidate : submissions.findRunnable(now, batchSize)) {
            submissions.claim(candidate.submissionId(), workerId, now.plusSeconds(120), now)
                    .ifPresent(claimed::add);
        }
        if (claimed.isEmpty()) {
            return;
        }
        if (claimed.size() == 1 || concurrency == 1) {
            for (ComposerSubmission submission : claimed) {
                processSafely(submission);
            }
            return;
        }
        // JDK 25 virtual threads + bounded permits: eliminates batch head-of-line blocking
        // while try-with-resources close() keeps tick() deterministically drained before returning.
        Semaphore permits = new Semaphore(concurrency);
        try (ExecutorService pool = Executors.newThreadPerTaskExecutor(
                Thread.ofVirtual().name("composer-sub-", 1).factory())) {
            for (ComposerSubmission submission : claimed) {
                pool.execute(() -> {
                    try {
                        permits.acquire();
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        return;
                    }
                    try {
                        processSafely(submission);
                    } finally {
                        permits.release();
                    }
                });
            }
        }
    }

    private void processSafely(ComposerSubmission submission) {
        try {
            generation.processClaimed(submission);
        } catch (RuntimeException exception) {
            log.warn("composer worker failed unexpectedly on {}: {}",
                    submission.submissionId(), exception.toString());
        }
    }
}
