package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationFailureCategory;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * W4c 重试状态的 PostgreSQL 往返:V64 列存在,JdbcGenerationTaskRepository 读写
 * attempt_count/next_attempt_at 与归因后的 error_payload;非终态行可更新,终态吸收不回退。
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class GenerationRetryJdbcDbTest {

    /** 每次运行独立行:终态行吸收后无法复用同一 task_id,残留由 @AfterEach 删除。 */
    private static final String TASK_ID = "gen_w4c_retry_" + UUID.randomUUID().toString().replace("-", "");
    private static final String OWNER = "usr_w4c_" + UUID.randomUUID().toString().substring(0, 8);

    @Autowired
    GenerationTaskRepository repository;

    @Autowired
    UserRepository users;

    @Autowired
    JdbcTemplate jdbc;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from generation_task where task_id = ?", TASK_ID);
        jdbc.update("delete from identity_user where id = ?", OWNER);
    }

    private void seedOwner() {
        Instant now = Instant.now();
        users.insert(new UserEntity(OWNER, OWNER + "@test.io", OWNER + "@test.io",
                "w4c retry owner", "active", now, now));
    }

    /**
     * Dead-letter membership is the production DAO JSON query: only FAILED rows whose
     * persisted error.code is generation_retry_exhausted are selected; other FAILED codes
     * and non-terminal rows are excluded however the retry limit is configured.
     */
    @Test
    void listRetryExhaustedSelectsOnlyDurableExhaustionCode() {
        seedOwner();
        Instant now = Instant.now();
        String exhaustedId = TASK_ID + "_dlx";
        String otherFailedId = TASK_ID + "_other";
        String queuedId = TASK_ID + "_q";
        repository.save(failedRow(exhaustedId, "generation_retry_exhausted", GenerationFailureCategory.PLATFORM, 3, now));
        repository.save(failedRow(otherFailedId, "generation_provider_request_rejected",
                GenerationFailureCategory.USER_INPUT, 1, now));
        repository.save(new GenerationTask(queuedId, "project_w4c", "shot_w4c",
                "agnes-video-2.5-flash", 1, "idem-w4c-" + now.toEpochMilli() + "-q", "fp-w4c", null, "{}",
                OWNER, GenerationTaskStatus.QUEUED, null, List.of(), null, now, now, null, 0, null));
        try {
            List<GenerationTask> dead = repository.listRetryExhausted(10);
            assertEquals(1, dead.size());
            assertEquals(exhaustedId, dead.get(0).taskId());
            assertEquals("generation_retry_exhausted", dead.get(0).error().code());
        } finally {
            jdbc.update("delete from generation_task where task_id in (?,?,?)",
                    exhaustedId, otherFailedId, queuedId);
        }
    }

    private GenerationTask failedRow(String taskId, String code, GenerationFailureCategory category,
                                     int attempts, Instant now) {
        return new GenerationTask(taskId, "project_w4c", "shot_w4c",
                "agnes-video-2.5-flash", 1, "idem-w4c-" + taskId, "fp-w4c", null, "{}",
                OWNER, GenerationTaskStatus.FAILED, "prov-w4c", List.of(),
                new GenerationError(code, "failure", false, category, Map.of("status", 503)),
                now.minusSeconds(120), now, now, attempts, null);
    }

    @Test
    void retryStateAndAttributionRoundTrip() {
        seedOwner();
        Instant now = Instant.now().minusSeconds(120);
        GenerationTask task = new GenerationTask(TASK_ID, "project_w4c", "shot_w4c",
                "agnes-video-2.5-flash", 1, "idem-w4c-" + now.toEpochMilli(), "fp-w4c", null, "{}",
                OWNER, GenerationTaskStatus.SUBMITTED, "prov-w4c", List.of(), null, now, now, null, 0, null);
        repository.save(task);

        GenerationTask deferred = repository.save(new GenerationTask(task.taskId(), task.projectId(),
                task.shotId(), task.model(), task.candidateCount(), task.idempotencyKey(),
                task.requestFingerprint(), task.reuseFingerprint(), task.requestPayloadJson(), task.ownerUserId(),
                GenerationTaskStatus.SUBMITTED, task.providerTaskId(), List.of(), null, task.createdAt(),
                Instant.now(), null, 2, now.plusSeconds(3600)));
        assertEquals(2, deferred.attemptCount());
        assertNotNull(deferred.nextAttemptAt());

        GenerationTask reloaded = repository.findById(TASK_ID).orElseThrow();
        assertEquals(2, reloaded.attemptCount());
        assertTrue(reloaded.nextAttemptAt().isAfter(Instant.now()));

        repository.save(new GenerationTask(reloaded.taskId(), reloaded.projectId(), reloaded.shotId(),
                reloaded.model(), reloaded.candidateCount(), reloaded.idempotencyKey(),
                reloaded.requestFingerprint(), reloaded.reuseFingerprint(), reloaded.requestPayloadJson(),
                reloaded.ownerUserId(), GenerationTaskStatus.FAILED, reloaded.providerTaskId(),
                reloaded.candidates(), new GenerationError("generation_retry_exhausted", "已尝试 3 次仍失败",
                        false, GenerationFailureCategory.PLATFORM,
                        Map.of("status", 503, "exception", "AiServerErrorException")),
                reloaded.createdAt(), Instant.now(), Instant.now(), 3, null));

        GenerationTask terminal = repository.findById(TASK_ID).orElseThrow();
        assertEquals(GenerationTaskStatus.FAILED, terminal.status());
        assertEquals(3, terminal.attemptCount());
        assertEquals("generation_retry_exhausted", terminal.error().code());
        assertEquals(GenerationFailureCategory.PLATFORM, terminal.error().category());
        assertEquals(Map.of("status", 503, "exception", "AiServerErrorException"),
                terminal.error().providerContext());

        // 终态吸收:迟到的 worker 写(含旧尝试次数)不能改写已终结的行。
        GenerationTask late = repository.save(new GenerationTask(terminal.taskId(), terminal.projectId(),
                terminal.shotId(), terminal.model(), terminal.candidateCount(), terminal.idempotencyKey(),
                terminal.requestFingerprint(), terminal.reuseFingerprint(), terminal.requestPayloadJson(),
                terminal.ownerUserId(), GenerationTaskStatus.SUBMITTED, terminal.providerTaskId(),
                List.of(), null, terminal.createdAt(), Instant.now(), null, 1, Instant.now().plusSeconds(60)));
        assertEquals(GenerationTaskStatus.FAILED, late.status(), "terminal rows stay absorbing");
        assertEquals(3, late.attemptCount(), "a late worker write must not roll back the durable bound");
    }
}
