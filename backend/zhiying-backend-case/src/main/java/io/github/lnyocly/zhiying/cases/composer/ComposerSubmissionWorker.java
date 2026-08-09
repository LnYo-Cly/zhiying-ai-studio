package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.UUID;

/** Durable dispatcher; the database row, not a JVM queue, is the recovery source. */
@Component
@ConditionalOnProperty(prefix = "zhiying.composer.worker", name = "enabled", havingValue = "true", matchIfMissing = true)
public class ComposerSubmissionWorker {
    private final ComposerSubmissionRepository submissions;
    private final ComposerGenerationCaseImpl generation;
    private final String workerId = "composer-worker-" + UUID.randomUUID();

    @Value("${zhiying.composer.worker.batch-size:10}")
    private int batchSize = 10;

    public ComposerSubmissionWorker(ComposerSubmissionRepository submissions,
                                    ComposerGenerationCaseImpl generation) {
        this.submissions = submissions;
        this.generation = generation;
    }

    @Scheduled(fixedDelayString = "${zhiying.composer.worker.interval-ms:1000}")
    public void tick() {
        Instant now = Instant.now();
        submissions.reclaimExpired(now);
        for (ComposerSubmission candidate : submissions.findRunnable(now, batchSize)) {
            submissions.claim(candidate.submissionId(), workerId, now.plusSeconds(120), now)
                    .ifPresent(generation::processClaimed);
        }
    }
}
