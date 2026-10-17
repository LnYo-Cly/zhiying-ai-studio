package io.github.lnyocly.zhiying.cases.agent.serial;

import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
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
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * P2 SQL round-trip: the episode-progress query collapses a replay onto its
 * original intent (one row per logical shot), instead of the old recent-rows
 * window.
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class SerialTaskJdbcDbTest {

    private static final String PROJECT = "proj_p2_" + UUID.randomUUID().toString().substring(0, 8);
    private static final String OWNER = "usr_p2_" + UUID.randomUUID().toString().substring(0, 8);

    @Autowired
    GenerationTaskRepository tasks;

    @Autowired
    UserRepository users;

    @Autowired
    JdbcTemplate jdbc;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from generation_task where project_id = ?", PROJECT);
        jdbc.update("delete from identity_user where id = ?", OWNER);
    }

    private void seedOwner() {
        Instant now = Instant.now();
        users.insert(new UserEntity(OWNER, OWNER + "@test.io", OWNER + "@test.io",
                "p2 season owner", "active", now, now));
    }

    private GenerationTask row(String taskId, String idem, String shotId, GenerationTaskStatus status,
                               Instant createdAt) {
        return new GenerationTask(taskId, PROJECT, shotId, "agnes-video-2.5-flash", 1,
                idem, "fp-" + taskId, null, "{}", OWNER, status, null, List.of(), null,
                createdAt, createdAt, null, 0, null);
    }

    @Test
    void episodeShotsCollapseReplayOntoOriginalIntent() {
        seedOwner();
        Instant now = Instant.now().minusSeconds(60);
        tasks.save(row("gen_p2_orig", "agent_ep2:ses:w1", "shot_orig", GenerationTaskStatus.FAILED, now));
        tasks.save(row("gen_p2_replay", "replay_agent_ep2:ses:w1", "shot_replay",
                GenerationTaskStatus.SUCCEEDED, now.plusSeconds(30)));
        tasks.save(row("gen_p2_ep3", "agent_ep3:ses:w2", "shot_ep3", GenerationTaskStatus.RUNNING, now));

        List<GenerationTask> rows = tasks.listEpisodeShots(PROJECT, 100);

        assertEquals(2, rows.size(), "replay and original share one logical shot: " + rows);
        GenerationTask ep2 = rows.stream()
                .filter(r -> r.idempotencyKey().contains("ep2")).findFirst().orElseThrow();
        assertEquals("gen_p2_replay", ep2.taskId(), "latest row wins");
        assertEquals(GenerationTaskStatus.SUCCEEDED, ep2.status());
        assertTrue(rows.stream().anyMatch(r -> r.idempotencyKey().contains("ep3")));
    }
}
