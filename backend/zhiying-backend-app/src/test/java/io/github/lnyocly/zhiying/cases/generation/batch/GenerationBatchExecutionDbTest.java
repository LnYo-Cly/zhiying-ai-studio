package io.github.lnyocly.zhiying.cases.generation.batch;

import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.generation.GenerationBilling;
import io.github.lnyocly.zhiying.cases.generation.GenerationTerminalEffects;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CyclicBarrier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Y7-PR2 real-PostgreSQL contract: one summary per finished batch, item-level
 * cancel/retry, owner-only board API and rescan rollup for a lost wake.
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class GenerationBatchExecutionDbTest {

    private static final String USER = "usr_pr2_batch";
    private static final String OTHER = "usr_pr2_other";
    private static final String SESSION = "ses_pr2_batch";
    private static final String WAIT = "wait_pr2_batch";
    private static final String RUN = "run_pr2_batch";
    private static final String FLAG = "generation.api.enabled";

    @Autowired GenerationBatchCase batchCase;
    @Autowired GenerationBatchControl control;
    @Autowired GenerationBatchCompletion completion;
    @Autowired GenerationTerminalEffects effects;
    @Autowired GenerationTaskRepository taskRows;
    @Autowired GenerationBilling billing;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;
    @MockBean GenerationJobQueue queue;
    @MockBean CurrentUserPort currentUser;
    @MockBean IStudioAgentCase agentCase;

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
        // 续跑回合已 park 出 async wait：投递命中（落空语义见 GenerationBatchCompletionTest）。
        when(agentCase.deliverAsyncOperationResult(anyString(), anyMap())).thenReturn(true);
        jdbc.update("""
                insert into identity_user (id, email, email_normalized, display_name, status, created_at, updated_at)
                values (?, ?, ?, ?, 'active', now(), now())
                """, USER, "pr2-batch@example.test", "pr2-batch@example.test", "PR2 Batch");
        jdbc.update("""
                insert into billing_credit_account (user_id, balance, frozen, updated_at)
                values (?, 10, 0, now())
                on conflict (user_id) do update set balance = 10, frozen = 0, updated_at = now()
                """, USER);
        jdbc.update("""
                insert into ai_model_catalog
                    (id, modality, provider_instance_id, protocol, display_name, context_window_tokens,
                     supports_vision, supports_tools, enabled, metadata_json, credit_cost, min_model_tier)
                select 'pr2-video', 'video', pi.id, 'provider_native', 'PR2 video', null,
                       false, false, true,
                       '{"parameterSchema":{"aspectRatio":{"enum":["9:16","16:9"]},"count":{"type":"integer","min":1,"max":4}}}'::jsonb,
                       1, 'free'
                  from ai_provider_instance pi order by pi.id limit 1
                on conflict (id) do update set enabled = true, credit_cost = 1
                """);
        jdbc.update("""
                insert into agent_session (id, user_id, workspace_id, project_id, title, status,
                                           provider_id, model_id, protocol, created_at, updated_at)
                values (?, ?, 'ws_pr2', 'prj_pr2', 'PR2', 'active', 'p', 'm', 'openai_chat_completions', now(), now())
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
                + "(select batch_id from generation_batch where owner_user_id in (?, ?))", USER, OTHER);
        jdbc.update("delete from generation_batch where owner_user_id in (?, ?)", USER, OTHER);
        jdbc.update("delete from generation_task where owner_user_id in (?, ?)", USER, OTHER);
        jdbc.update("delete from agent_approval_resolution where user_id in (?, ?)", USER, OTHER);
        jdbc.update("delete from agent_run where user_id in (?, ?)", USER, OTHER);
        jdbc.update("delete from agent_session where user_id in (?, ?)", USER, OTHER);
        jdbc.update("delete from billing_credit_ledger where user_id in (?, ?)", USER, OTHER);
        jdbc.update("delete from billing_credit_reservation where user_id in (?, ?)", USER, OTHER);
        jdbc.update("delete from billing_credit_account where user_id in (?, ?)", USER, OTHER);
        jdbc.update("delete from identity_user where id in (?, ?)", USER, OTHER);
        jdbc.update("delete from ai_model_catalog where id = 'pr2-video'");
    }

    @Test
    void twoItemBatchWakesOnceWithBothItemsAndPartialStatus() {
        GenerationBatchCase.Outcome outcome = approve();

        GenerationTask first = terminal(outcome.taskIds().get(0), GenerationTaskStatus.SUCCEEDED, null);
        billing.settleForTerminal(first);
        effects.wakeAgent(first, Map.of("ok", true));
        verify(agentCase, never()).deliverAsyncOperationResult(anyString(), anyMap());

        GenerationTask second = terminal(outcome.taskIds().get(1), GenerationTaskStatus.FAILED,
                new GenerationError("generation_provider_error", "provider exploded", false));
        billing.settleForTerminal(second);
        effects.wakeAgent(second, Map.of("ok", false));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> summary = ArgumentCaptor.forClass(Map.class);
        verify(agentCase, times(1)).deliverAsyncOperationResult(eq(outcome.batchId()), summary.capture());
        Map<String, Object> delivered = summary.getValue();
        assertEquals("partial", delivered.get("status"));
        assertEquals(2, ((List<?>) delivered.get("items")).size());
        Map<?, ?> counts = (Map<?, ?>) delivered.get("summary");
        assertEquals(2, counts.get("requested"));
        assertEquals(2, counts.get("approved"));
        assertEquals(1, counts.get("succeeded"));
        assertEquals(1, counts.get("failed"));
        assertEquals("partial", batchStatus(outcome.batchId()));
        assertEquals("failed", itemStatus(outcome.batchId(), 1));
    }

    @Test
    void concurrentTerminalItemsWakeTheAgentExactlyOnce() throws Exception {
        GenerationBatchCase.Outcome outcome = approve();
        GenerationTask first = terminal(outcome.taskIds().get(0), GenerationTaskStatus.SUCCEEDED, null);
        GenerationTask second = terminal(outcome.taskIds().get(1), GenerationTaskStatus.SUCCEEDED, null);
        CyclicBarrier barrier = new CyclicBarrier(2);

        Thread one = new Thread(() -> {
            await(barrier);
            effects.wakeAgent(first, Map.of("ok", true));
        });
        Thread two = new Thread(() -> {
            await(barrier);
            effects.wakeAgent(second, Map.of("ok", true));
        });
        one.start();
        two.start();
        one.join();
        two.join();

        verify(agentCase, times(1)).deliverAsyncOperationResult(eq(outcome.batchId()), anyMap());
        assertEquals("succeeded", batchStatus(outcome.batchId()));
    }

    @Test
    void cancelKeepsTheSucceededItemAndRefundsOnlyTheUnfinishedOne() {
        GenerationBatchCase.Outcome outcome = approve();
        GenerationTask first = terminal(outcome.taskIds().get(0), GenerationTaskStatus.SUCCEEDED, null);
        billing.settleForTerminal(first);

        Map<String, Object> view = control.cancel(outcome.batchId());

        assertEquals("cancelled", itemStatus(outcome.batchId(), 1));
        assertEquals("partial", view.get("status"));
        assertEquals(1, count("select count(*) from billing_credit_ledger "
                + "where user_id = ? and type = 'settle' and ref_type = 'gen_settle' and ref_id = ?",
                USER, outcome.taskIds().get(0)));
        assertEquals(1, count("select count(*) from billing_credit_ledger "
                + "where user_id = ? and type = 'refund' and ref_type = 'gen_refund' and ref_id = ?",
                USER, outcome.taskIds().get(1)));
        assertEquals(0, count("select count(*) from billing_credit_ledger "
                + "where user_id = ? and ref_type = 'gen_refund' and ref_id = ?",
                USER, outcome.taskIds().get(0)));
        assertEquals(9, count("select balance from billing_credit_account where user_id = ?", USER));
    }

    @Test
    void retryMintsANewTaskAndFreezeAndRefusesAfterClose() {
        GenerationBatchCase.Outcome outcome = approve();
        GenerationTask failed = terminal(outcome.taskIds().get(1), GenerationTaskStatus.FAILED,
                new GenerationError("generation_provider_error", "provider exploded", false));
        billing.settleForTerminal(failed);
        effects.wakeAgent(failed, Map.of("ok", false));

        Map<String, Object> view = control.retry(outcome.batchId(), 1);

        String newTaskId = itemTaskId(outcome.batchId(), 1);
        assertNotEquals(failed.taskId(), newTaskId);
        assertTrue(taskRows.findById(failed.taskId()).isPresent(), "the old attempt row stays for audit");
        assertEquals(1, count("select count(*) from billing_credit_ledger "
                + "where user_id = ? and type = 'freeze' and ref_type = 'gen_freeze' and ref_id = ?",
                USER, newTaskId));
        assertEquals(2, ((List<?>) view.get("items")).size());

        terminal(outcome.taskIds().get(0), GenerationTaskStatus.SUCCEEDED, null);
        terminal(newTaskId, GenerationTaskStatus.FAILED,
                new GenerationError("generation_provider_error", "still broken", false));
        assertEquals(1, completion.sweepStale(50));

        ApiProblem closed = assertThrows(ApiProblem.class,
                () -> control.retry(outcome.batchId(), 1));
        assertEquals(HttpStatus.CONFLICT, closed.status());
        assertEquals("GENERATION_BATCH_CLOSED", closed.code());
    }

    @Test
    void nonOwnerSeesNotFoundOnEveryBatchEntry() {
        GenerationBatchCase.Outcome outcome = approve();
        when(currentUser.userId()).thenReturn(OTHER);

        ApiProblem detail = assertThrows(ApiProblem.class, () -> control.detail(outcome.batchId()));
        ApiProblem cancel = assertThrows(ApiProblem.class, () -> control.cancel(outcome.batchId()));
        ApiProblem retry = assertThrows(ApiProblem.class, () -> control.retry(outcome.batchId(), 0));

        assertEquals(HttpStatus.NOT_FOUND, detail.status());
        assertEquals(HttpStatus.NOT_FOUND, cancel.status());
        assertEquals(HttpStatus.NOT_FOUND, retry.status());
        assertEquals("GENERATION_BATCH_NOT_FOUND", detail.code());
    }

    @Test
    void rescanClosesAStaleBatchExactlyOnce() {
        GenerationBatchCase.Outcome outcome = approve();
        terminal(outcome.taskIds().get(0), GenerationTaskStatus.SUCCEEDED, null);
        GenerationTask second = terminal(outcome.taskIds().get(1), GenerationTaskStatus.FAILED,
                new GenerationError("generation_provider_error", "boom", false));
        billing.settleForTerminal(second);

        assertEquals(1, completion.sweepStale(50));
        assertEquals(0, completion.sweepStale(50), "a closed batch is never rolled up twice");

        verify(agentCase, times(1)).deliverAsyncOperationResult(eq(outcome.batchId()), anyMap());
        assertEquals("partial", batchStatus(outcome.batchId()));
    }

    private GenerationBatchCase.Outcome approve() {
        GenerationBatchCase.Outcome outcome = tx.execute(status -> batchCase.execute(
                session(), WAIT, args(), request(), "ses_pr2_batch:wait_pr2_batch"));
        assertNotNull(outcome);
        assertEquals(2, outcome.taskIds().size());
        return outcome;
    }

    private GenerationTask terminal(String taskId, GenerationTaskStatus status, GenerationError error) {
        GenerationTask current = taskRows.findById(taskId).orElseThrow();
        Instant now = Instant.now();
        return taskRows.save(new GenerationTask(current.taskId(), current.projectId(), current.shotId(),
                current.model(), current.candidateCount(), current.idempotencyKey(),
                current.requestFingerprint(), current.reuseFingerprint(), current.requestPayloadJson(),
                current.ownerUserId(), status, current.providerTaskId(), current.candidates(), error,
                current.createdAt(), now, now, current.attemptCount(), null));
    }

    private String batchStatus(String batchId) {
        return jdbc.queryForObject("select status from generation_batch where batch_id = ?",
                String.class, batchId);
    }

    private String itemStatus(String batchId, int index) {
        return jdbc.queryForObject("select status from generation_batch_item "
                + "where batch_id = ? and item_index = ?", String.class, batchId, index);
    }

    private String itemTaskId(String batchId, int index) {
        return jdbc.queryForObject("select current_task_id from generation_batch_item "
                + "where batch_id = ? and item_index = ?", String.class, batchId, index);
    }

    private static Map<String, Object> args() {
        return Map.of("items", List.of(
                Map.of("modality", "video", "modelId", "pr2-video", "prompt", "镜头 0",
                        "spec", Map.of("aspectRatio", "9:16", "count", 1)),
                Map.of("modality", "video", "modelId", "pr2-video", "prompt", "镜头 1",
                        "spec", Map.of("aspectRatio", "9:16", "count", 1))));
    }

    private static ApprovalDecisionRequestDTO request() {
        return new ApprovalDecisionRequestDTO("approve", null, null, null, null, null);
    }

    private static AgentSessionEntity session() {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId(SESSION);
        session.setUserId(USER);
        session.setWorkspaceId("ws_pr2");
        session.setProjectId("prj_pr2");
        return session;
    }

    private int count(String sql, Object... args) {
        Integer value = jdbc.queryForObject(sql, Integer.class, args);
        return value == null ? 0 : value;
    }

    private static void await(CyclicBarrier barrier) {
        try {
            barrier.await();
        } catch (Exception exception) {
            throw new IllegalStateException(exception);
        }
    }
}
