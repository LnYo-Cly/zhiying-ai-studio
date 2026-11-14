package io.github.lnyocly.zhiying.cases.generation.batch;

import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

/**
 * Real PostgreSQL transaction contract for Y7-PR1: one failed item freeze rolls back
 * every task/freeze in the batch, and replaying the same approval creates no second batch.
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class GenerationBatchDbTest {

    private static final String USER = "usr_pr1_batch";
    private static final String SESSION = "ses_pr1_batch";
    private static final String WAIT = "wait_pr1_batch";
    private static final String RUN = "run_pr1_batch";
    private static final String FLAG = "generation.api.enabled";

    @Autowired GenerationBatchCase batchCase;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;
    @MockBean GenerationJobQueue queue;
    @MockBean CurrentUserPort currentUser;

    /** 生成开关在空库（CI）默认关闭：测试期间显式打开，结束后恢复原值。 */
    private Boolean flagBefore;

    @BeforeEach
    void seed() {
        cleanup();
        flagBefore = jdbc.query("select enabled from operations_feature_flag where key = ?",
                rs -> rs.next() ? rs.getBoolean(1) : null, FLAG);
        jdbc.update("""
                insert into operations_feature_flag (key, enabled, created_at, updated_at)
                values (?, true, now(), now())
                on conflict (key) do update set enabled = true, updated_at = now()
                """, FLAG);
        when(currentUser.userId()).thenReturn(USER);
        jdbc.update("""
                insert into identity_user (id, email, email_normalized, display_name, status, created_at, updated_at)
                values (?, ?, ?, ?, 'active', now(), now())
                """, USER, "pr1-batch@example.test", "pr1-batch@example.test", "PR1 Batch");
        jdbc.update("""
                insert into billing_credit_account (user_id, balance, frozen, updated_at)
                values (?, 10, 0, now())
                on conflict (user_id) do update set balance = 10, frozen = 0, updated_at = now()
                """, USER);
        jdbc.update("""
                insert into ai_model_catalog
                    (id, modality, provider_instance_id, protocol, display_name, context_window_tokens,
                     supports_vision, supports_tools, enabled, metadata_json, credit_cost, min_model_tier)
                select 'pr1-video', 'video', pi.id, 'provider_native', 'PR1 video', null,
                       false, false, true,
                       '{"parameterSchema":{"aspectRatio":{"enum":["9:16","16:9"]},"count":{"type":"integer","min":1,"max":4}}}'::jsonb,
                       1, 'free'
                  from ai_provider_instance pi order by pi.id limit 1
                on conflict (id) do update set enabled = true, credit_cost = 1
                """);
        jdbc.update("""
                insert into agent_session (id, user_id, workspace_id, project_id, title, status,
                                           provider_id, model_id, protocol, created_at, updated_at)
                values (?, ?, 'ws_pr1', 'prj_pr1', 'PR1', 'active', 'p', 'm', 'openai_chat_completions', now(), now())
                """, SESSION, USER);
        jdbc.update("""
                insert into agent_run (id, session_id, user_id, status, trigger_kind, request_json,
                                       result_json, started_at)
                values (?, ?, ?, 'waiting_approval', 'user_message', '{}'::jsonb, ?::jsonb, now())
                """, RUN, SESSION, USER, "{\"waitId\":\"" + WAIT + "\"}");
    }

    @AfterEach
    void restoreFlag() {
        cleanup();
        if (flagBefore == null) {
            jdbc.update("delete from operations_feature_flag where key = ?", FLAG);
        } else {
            jdbc.update("update operations_feature_flag set enabled = ? where key = ?", flagBefore, FLAG);
        }
    }

    void cleanup() {
        jdbc.update("delete from generation_batch_item where batch_id in "
                + "(select batch_id from generation_batch where owner_user_id = ?)", USER);
        jdbc.update("delete from generation_batch where owner_user_id = ?", USER);
        jdbc.update("delete from generation_task where owner_user_id = ?", USER);
        jdbc.update("delete from agent_approval_resolution where user_id = ?", USER);
        jdbc.update("delete from agent_run where user_id = ?", USER);
        jdbc.update("delete from agent_session where user_id = ?", USER);
        jdbc.update("delete from billing_credit_ledger where user_id = ?", USER);
        jdbc.update("delete from billing_credit_reservation where user_id = ?", USER);
        jdbc.update("delete from billing_credit_account where user_id = ?", USER);
        jdbc.update("delete from identity_user where id = ?", USER);
        jdbc.update("delete from ai_model_catalog where id = 'pr1-video'");
    }

    @Test
    void oneFailedFreezeRollsBackEveryTaskAndKeepsTheWaitOpen() {
        jdbc.update("update billing_credit_account set balance = 1, frozen = 0 where user_id = ?", USER);

        ApiProblem failure = assertThrows(ApiProblem.class, () -> tx.executeWithoutResult(status ->
                batchCase.execute(session(), WAIT, args(), request(), "ses_pr1_batch:wait_pr1_batch")));
        // 必须是第 2 项冻结失败触发的回滚，而不是开关关闭等前置拒绝。
        assertEquals("INSUFFICIENT_CREDITS", failure.code());

        assertEquals(0, count("select count(*) from generation_task where owner_user_id = ?", USER));
        assertEquals(0, count("select count(*) from generation_batch where owner_user_id = ?", USER));
        assertEquals(0, count("select count(*) from billing_credit_ledger where user_id = ?", USER));
        assertEquals(0, count("select count(*) from billing_credit_reservation where user_id = ?", USER));
        assertEquals(0, count("select frozen from billing_credit_account where user_id = ?", USER));
        assertEquals("waiting_approval", jdbc.queryForObject(
                "select status from agent_run where id = ?", String.class, RUN));
    }

    @Test
    void repeatedApprovalCreatesOneBatchAndTwoTasks() {
        Map<String, Object> arguments = args();
        ApprovalDecisionRequestDTO request = request();

        GenerationBatchCase.Outcome first = tx.execute(status -> batchCase.execute(
                session(), WAIT, arguments, request, "ses_pr1_batch:wait_pr1_batch"));
        GenerationBatchCase.Outcome replay = tx.execute(status -> batchCase.execute(
                session(), WAIT, arguments, request, "ses_pr1_batch:wait_pr1_batch"));

        assertEquals(first.batchId(), replay.batchId());
        assertEquals(2, replay.taskIds().size());
        assertEquals(1, count("select count(*) from generation_batch where owner_user_id = ?", USER));
        assertEquals(2, count("select count(*) from generation_task where owner_user_id = ?", USER));
        assertEquals(2, count("select count(*) from generation_batch_item where batch_id = ?", first.batchId()));
        assertEquals(2, count("select count(*) from billing_credit_ledger "
                + "where user_id = ? and type = 'freeze' and ref_type = 'gen_freeze'", USER));
        assertEquals(2, count("select count(*) from billing_credit_reservation where user_id = ?", USER));
    }

    private static Map<String, Object> args() {
        return Map.of("items", List.of(
                Map.of("modality", "video", "modelId", "pr1-video", "prompt", "镜头 0",
                        "spec", Map.of("aspectRatio", "9:16", "count", 1)),
                Map.of("modality", "video", "modelId", "pr1-video", "prompt", "镜头 1",
                        "spec", Map.of("aspectRatio", "9:16", "count", 1))));
    }

    private static ApprovalDecisionRequestDTO request() {
        return new ApprovalDecisionRequestDTO("approve", null, null, null, null, null);
    }

    private static AgentSessionEntity session() {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId(SESSION);
        session.setUserId(USER);
        session.setWorkspaceId("ws_pr1");
        session.setProjectId("prj_pr1");
        return session;
    }

    private int count(String sql, Object... args) {
        Integer value = jdbc.queryForObject(sql, Integer.class, args);
        return value == null ? 0 : value;
    }
}
