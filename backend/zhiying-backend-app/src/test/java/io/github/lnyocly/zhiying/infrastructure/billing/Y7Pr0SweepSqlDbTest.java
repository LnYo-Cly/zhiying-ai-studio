package io.github.lnyocly.zhiying.infrastructure.billing;

import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentRunDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.ICreditReservationDao;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * Y7-PR0 真库契约（PostgreSQL）：
 * <ul>
 *   <li>{@code claimStaleRedrive} 在 {@code result_json} 为 null 时也写下 redriveAt，窗口内第二次认领返回 0；</li>
 *   <li>{@code listFrozenRefs} 只返回 task 已终态的冻结，非终态冻结不占用每轮 limit。</li>
 * </ul>
 */
@SpringBootTest(properties = {
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
@Transactional
class Y7Pr0SweepSqlDbTest {

    private static final String USER = "usr_y7pr0";
    private static final String SESSION = "ses_y7pr0";

    @Autowired IAgentRunDao runs;
    @Autowired ICreditReservationDao reservations;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void seed() {
        if (jdbc.queryForObject("select count(*) from identity_user where id = ?", Integer.class, USER) == 0) {
            jdbc.update("""
                    insert into identity_user (id, email, email_normalized, display_name, status, created_at, updated_at)
                    values (?, 'y7pr0@example.test', 'y7pr0@example.test', 'Y7PR0', 'active', now(), now())
                    """, USER);
        }
        if (jdbc.queryForObject("select count(*) from agent_session where id = ?", Integer.class, SESSION) == 0) {
            jdbc.update("""
                    insert into agent_session (id, user_id, workspace_id, provider_id, model_id, created_at, updated_at)
                    values (?, ?, 'ws_y7pr0', 'p', 'm', now(), now())
                    """, SESSION, USER);
        }
    }

    @Test
    void claimStampsRedriveEvenWhenResultJsonIsNull() {
        String runId = "run_y7pr0_" + System.nanoTime() % 1_000_000;
        jdbc.update("""
                insert into agent_run (id, session_id, user_id, status, trigger_kind, started_at, result_json)
                values (?, ?, ?, 'queued', 'resume_approval', now(), null)
                """, runId, SESSION, USER);
        long now = Instant.now().toEpochMilli();

        assertEquals(1, runs.claimStaleRedrive(runId, USER, now, now - 60_000));
        assertEquals(0, runs.claimStaleRedrive(runId, USER, now + 1, now - 60_000));
    }

    @Test
    void frozenRefsSkipNonTerminalTasks() {
        String running = task("running");
        String failed = task("failed");
        freeze(running);
        freeze(failed);

        List<String> refs = reservations.listFrozenRefs("gen_freeze", Instant.now().plusSeconds(60), 1);

        assertEquals(List.of(failed), refs);
    }

    private String task(String status) {
        String id = UUID.randomUUID().toString();
        jdbc.update("""
                insert into generation_task (task_id, project_id, shot_id, idempotency_key, request_fingerprint, model,
                                             status, candidate_count, request_payload, created_at, updated_at)
                values (?::uuid, 'prj_y7pr0', 'shot', ?, 'fp', 'seedance', ?, 1, '{}'::jsonb, now(), now())
                """, id, id, status);
        return id;
    }

    private void freeze(String taskId) {
        // running 先插且更早：没有终态过滤时它会占掉 limit=1。
        jdbc.update("""
                insert into billing_credit_reservation (reservation_id, user_id, freeze_ref_type, ref_id, amount, status,
                                                        created_at, updated_at)
                values (?, ?, 'gen_freeze', ?, 10, 'frozen', now() - interval '1 hour' + (select count(*) from billing_credit_reservation where user_id = ?) * interval '1 second', now())
                """, "res_" + taskId.substring(0, 20), USER, taskId, USER);
    }
}
