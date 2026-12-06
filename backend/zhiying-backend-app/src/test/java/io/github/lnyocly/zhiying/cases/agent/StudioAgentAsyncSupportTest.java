package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * H4 durable ASYNC wait lifecycle at the case layer: poller delivery is CAS-fenced
 * and idempotent; the sweeper reconciles delivered-but-never-resumed and
 * expired-lease zombie executions.
 */
class StudioAgentAsyncSupportTest {

    private final FakeRuns runs = new FakeRuns();
    private final FakeSessions sessions = new FakeSessions();
    private final AgentRunEventBus bus = new AgentRunEventBus();
    private final List<Runnable> submitted = new ArrayList<>();
    private final Map<String, Object> asyncWait = Map.of(
            "waitId", "w_1", "sessionId", "ses_1", "operationId", "gen_42", "executionId", "exe_1");
    private final Map<String, Object> batchWait = Map.of(
            "waitId", "w_2", "sessionId", "ses_1", "operationId", "batch_9", "executionId", "exe_2");
    private final AtomicReference<String> waitStatus = new AtomicReference<>("OPEN");
    private final AtomicReference<Map<String, Object>> execInfo = new AtomicReference<>();
    private final AtomicReference<String> reconciledTo = new AtomicReference<>();
    private final AtomicReference<Map<String, Object>> openAsyncWait = new AtomicReference<>(asyncWait);
    private final AtomicReference<List<Map<String, Object>>> pendingApprovals =
            new AtomicReference<>(List.of());

    private final AgentRuntimePort gateway = (AgentRuntimePort) Proxy.newProxyInstance(
            getClass().getClassLoader(), new Class<?>[] { AgentRuntimePort.class },
            (proxy, method, args) -> switch (method.getName()) {
                case "findAsyncWaitByOperationId" -> "gen_42".equals(args[0]) ? asyncWait
                        : "batch_9".equals(args[0]) ? batchWait : null;
                case "findOpenAsyncWait" -> "ses_1".equals(args[0]) ? openAsyncWait.get() : null;
                case "listPendingApprovals" -> "ses_1".equals(args[0]) ? pendingApprovals.get() : List.of();
                case "waitStatus" -> waitStatus.get();
                case "latestExecutionInfo" -> execInfo.get();
                case "reconcileExecution" -> { reconciledTo.set(String.valueOf(args[2])); yield null; }
                case "resumeExecution" ->
                        throw new AgentRuntimePort.ExecutionConflictException("conflict probe");
                default -> throw new UnsupportedOperationException(method.getName());
            });

    private StudioAgentAsyncSupport support() {
        return new StudioAgentAsyncSupport(sessions, runs, gateway, modelCatalog(), null,
                new StudioAgentPayloadMapper(new ObjectMapper()), null, bus, submitted::add);
    }

    private static ModelCatalogRepository modelCatalog() {
        return (ModelCatalogRepository) Proxy.newProxyInstance(
                StudioAgentAsyncSupportTest.class.getClassLoader(),
                new Class<?>[] { ModelCatalogRepository.class },
                (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> Map.of("creditCost", 5);
                    case "enabledRoutePlatformCodes" -> Map.of("model_a", Set.of("openai"));
                    default -> null;
                });
    }

    private AgentRunEntity parkedRun() {
        AgentRunEntity run = new AgentRunEntity();
        run.setId("run_parked");
        run.setSessionId("ses_1");
        run.setUserId("u_1");
        run.setStatus("waiting_async");
        run.setTriggerKind("user_message");
        run.setResultJson("{\"waitId\":\"w_1\",\"taskId\":\"gen_42\"}");
        run.setStartedAt(Instant.now().minusSeconds(600));
        runs.rows.put(run.getId(), run);
        return run;
    }

    @Test
    void deliverResumesParkedRunExactlyOnce() {
        sessions.session = session();
        parkedRun();

        assertTrue(support().deliverAsyncOperationResult("gen_42",
                Map.of("ok", true, "status", "succeeded")));

        AgentRunEntity parked = runs.rows.get("run_parked");
        assertEquals("succeeded", parked.getStatus());
        assertTrue(parked.getResultJson().contains("resumedByRunId"));
        AgentRunEntity resume = runs.rows.values().stream()
                .filter(r -> "resume_async".equals(r.getTriggerKind())).findFirst().orElse(null);
        assertNotNull(resume, "the wake creates a resume_async run");
        assertEquals("queued", resume.getStatus());
        assertEquals(1, submitted.size(), "the resume turn is submitted to the executor");

        // Second delivery (duplicate poll tick): parked run already closed → replay-free no-op.
        assertTrue(support().deliverAsyncOperationResult("gen_42",
                Map.of("ok", true, "status", "succeeded")));
        assertEquals(1, submitted.size());
        assertEquals(2, runs.rows.size());
    }

    /** Y7-PR2: a batch wake resumes exactly once on the batchId and emits batch.completed. */
    @Test
    void batchDeliveryResumesOnceAndEmitsBatchCompleted() {
        sessions.session = session();
        AgentRunEntity parked = parkedRun();
        parked.setResultJson("{\"waitId\":\"w_2\",\"operationId\":\"batch_9\",\"batchId\":\"batch_9\"}");
        Map<String, Object> summary = Map.of(
                "ok", true, "status", "partial", "batchId", "batch_9",
                "summary", Map.of("requested", 2, "approved", 2, "succeeded", 1,
                        "failed", 1, "cancelled", 0),
                "items", List.of(
                        Map.of("index", 0, "taskId", "gen_a", "status", "succeeded"),
                        Map.of("index", 1, "taskId", "gen_b", "status", "failed")));

        assertTrue(support().deliverAsyncOperationResult("batch_9", summary));
        assertTrue(support().deliverAsyncOperationResult("batch_9", summary));
        assertEquals(1, submitted.size(), "a duplicate batch delivery never resumes twice");
        assertEquals(2, runs.rows.size());

        AgentRunEntity resume = runs.rows.values().stream()
                .filter(r -> "resume_async".equals(r.getTriggerKind())).findFirst().orElseThrow();
        List<String> events = new ArrayList<>();
        bus.subscribe(resume.getId(), 0, entry -> events.add(entry.type()));
        assertEquals(List.of("batch.completed"), events);
    }

    @Test
    void byokUserScopedModelChargesZeroOnAsyncResume() {
        sessions.session = session();
        parkedRun();
        AtomicInteger observedCost = new AtomicInteger(-1);
        StudioAgentTurnRunner runner = new StudioAgentTurnRunner(sessions, null, runs, null, null,
                gateway, null, new StudioAgentPayloadMapper(new ObjectMapper()), bus, null, null) {
            @Override
            void runAsyncResume(AgentSessionEntity session, AgentRunEntity run,
                                Map<String, Object> waitDelivery, int chatCost, List<String> runtimeSkillNames) {
                observedCost.set(chatCost);
            }
        };
        UserProviderCredentialRepository creds = (UserProviderCredentialRepository) Proxy.newProxyInstance(
                StudioAgentAsyncSupportTest.class.getClassLoader(),
                new Class<?>[] { UserProviderCredentialRepository.class },
                (proxy, method, args) -> "enabledPlatformCodes".equals(method.getName()) ? Set.of("openai") : Set.of());
        StudioAgentAsyncSupport byokSupport = new StudioAgentAsyncSupport(sessions, runs, gateway, modelCatalog(),
                creds, new StudioAgentPayloadMapper(new ObjectMapper()), runner, bus, Runnable::run);

        assertTrue(byokSupport.deliverAsyncOperationResult("gen_42", Map.of("ok", true, "status", "succeeded")));
        assertEquals(0, observedCost.get(), "BYOK user-scoped model must not be charged platform credits on async resume");
    }

    @Test
    void deliverWithoutOwningWaitIsNotConsumed() {
        assertFalse(support().deliverAsyncOperationResult("gen_other", Map.of("ok", true)));
        assertTrue(submitted.isEmpty());
    }

    @Test
    void deliverWithoutParkedRunStillResumesExecution() {
        // Crash window: the wait exists but the run row never parked — the execution
        // is still legitimately WAITING, so the delivery must resume it anyway.
        sessions.session = session();
        assertTrue(support().deliverAsyncOperationResult("gen_42", Map.of("ok", true)));
        assertEquals(1, runs.rows.size());
        assertEquals("resume_async", runs.rows.values().iterator().next().getTriggerKind());
        assertEquals(1, submitted.size());
    }

    @Test
    void sweepReResumesDeliveredButNeverResumedRun() {
        sessions.session = session();
        parkedRun();
        waitStatus.set("DELIVERED");

        assertEquals(1, support().sweepStaleRuns());
        AgentRunEntity parked = runs.rows.get("run_parked");
        assertEquals("succeeded", parked.getStatus());
        assertTrue(parked.getResultJson().contains("swept"));
        assertTrue(runs.rows.values().stream().anyMatch(r -> "resume_async".equals(r.getTriggerKind())));
        assertEquals(1, submitted.size());
    }

    @Test
    void sweepLeavesOpenWaitUntouched() {
        sessions.session = session();
        parkedRun();
        waitStatus.set("OPEN");
        assertEquals(0, support().sweepStaleRuns());
        assertEquals("waiting_async", runs.rows.get("run_parked").getStatus());
    }

    @Test
    void sweepCancelsRunWhoseWaitIsGone() {
        sessions.session = session();
        parkedRun();
        waitStatus.set(null);
        assertEquals(1, support().sweepStaleRuns());
        assertEquals("cancelled", runs.rows.get("run_parked").getStatus());
    }

    @Test
    void sweepReconcilesUnknownExecutionAndFailsRun() {
        sessions.session = session();
        AgentRunEntity stale = new AgentRunEntity();
        stale.setId("run_resume");
        stale.setSessionId("ses_1");
        stale.setUserId("u_1");
        stale.setStatus("running");
        stale.setTriggerKind("resume_async");
        stale.setStartedAt(Instant.now().minusSeconds(600));
        runs.rows.put(stale.getId(), stale);
        execInfo.set(Map.of("executionId", "exe_1", "status", "UNKNOWN"));

        assertEquals(1, support().sweepStaleRuns());
        assertEquals("FAILED", reconciledTo.get());
        assertEquals("failed", stale.getStatus());
        assertEquals("AGENT_LOOP_ERROR", stale.getErrorCode());
    }

    @Test
    void sweepRedrivesReadyExecution() {
        sessions.session = session();
        AgentRunEntity stale = staleRun("run_resume", "resume_async");
        execInfo.set(Map.of("executionId", "exe_1", "status", "READY"));

        assertEquals(1, support().sweepStaleRuns());
        assertEquals(1, submitted.size());
        assertNull(reconciledTo.get());
    }

    /** Y7-PR0: an approval resume stranded queued after the decision commit is re-driven. */
    @Test
    void sweepReDrivesStaleResumeApproval() {
        sessions.session = session();
        AgentRunEntity stale = staleRun("run_approval", "resume_approval");
        execInfo.set(Map.of("executionId", "exe_1", "status", "READY"));

        assertEquals(1, support().sweepStaleRuns());
        assertEquals(1, submitted.size(), "the stranded approval resume is submitted to the turn executor");

        assertEquals(0, support().sweepStaleRuns(), "a second sweep must not re-drive the same run");
        assertEquals(1, submitted.size(), "re-drive happens exactly once");
    }

    @Test
    void sweepReconcilesUnknownResumeApprovalAndFailsRun() {
        sessions.session = session();
        AgentRunEntity stale = staleRun("run_approval", "resume_approval");
        execInfo.set(Map.of("executionId", "exe_1", "status", "UNKNOWN"));

        assertEquals(1, support().sweepStaleRuns());
        assertEquals("FAILED", reconciledTo.get());
        assertEquals("failed", stale.getStatus());
        assertEquals("AGENT_LOOP_ERROR", stale.getErrorCode());
        assertEquals(0, support().sweepStaleRuns(), "a terminal run is not processed twice");
        assertEquals(0, submitted.size());
    }

    @Test
    void sweepClosesTerminalResumeApprovalOnce() {
        sessions.session = session();
        AgentRunEntity stale = staleRun("run_approval", "resume_approval");
        execInfo.set(Map.of("executionId", "exe_1", "status", "SUCCEEDED", "outputText", "done"));

        assertEquals(1, support().sweepStaleRuns());
        assertEquals("succeeded", stale.getStatus());
        assertEquals(0, support().sweepStaleRuns());
        assertEquals(0, submitted.size());
    }

    @Test
    void sweepReparksWaitingResumeApprovalOnAsyncWait() {
        sessions.session = session();
        AgentRunEntity stale = staleRun("run_approval", "resume_approval");
        execInfo.set(Map.of("executionId", "exe_1", "status", "WAITING"));

        assertEquals(1, support().sweepStaleRuns());
        assertEquals("waiting_async", stale.getStatus());
        assertEquals(0, support().sweepStaleRuns(), "a re-parked run is no longer a stale resumable");
    }

    @Test
    void sweepReparksWaitingResumeApprovalOnApprovalWait() {
        sessions.session = session();
        AgentRunEntity stale = staleRun("run_approval", "resume_approval");
        execInfo.set(Map.of("executionId", "exe_1", "status", "WAITING"));
        openAsyncWait.set(null);
        pendingApprovals.set(List.of(Map.of(
                "waitId", "w_appr", "toolName", "request_generation", "callId", "call_1")));

        assertEquals(1, support().sweepStaleRuns());
        assertEquals("waiting_approval", stale.getStatus());
        assertTrue(stale.getResultJson().contains("\"waitId\":\"w_appr\""));
        assertEquals(0, support().sweepStaleRuns());
    }

    private AgentRunEntity staleRun(String id, String triggerKind) {
        AgentRunEntity stale = new AgentRunEntity();
        stale.setId(id);
        stale.setSessionId("ses_1");
        stale.setUserId("u_1");
        stale.setStatus("queued");
        stale.setTriggerKind(triggerKind);
        stale.setResultJson("{}");
        stale.setStartedAt(Instant.now().minusSeconds(600));
        runs.rows.put(stale.getId(), stale);
        return stale;
    }

    private static AgentSessionEntity session() {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId("ses_1");
        session.setUserId("u_1");
        session.setWorkspaceId("ws_1");
        session.setModelId("model_a");
        session.setAi4jSessionId("ai4j_ses_1");
        return session;
    }

    private static final class FakeRuns implements AgentRunRepository {
        final Map<String, AgentRunEntity> rows = new LinkedHashMap<>();
        final Map<String, Long> redriveAt = new LinkedHashMap<>();

        @Override
        public int insert(AgentRunEntity entity) {
            rows.put(entity.getId(), entity);
            return 1;
        }

        @Override
        public int finish(AgentRunEntity entity) {
            AgentRunEntity row = rows.get(entity.getId());
            if (row == null || List.of("succeeded", "failed", "cancelled").contains(row.getStatus())) {
                return 0;
            }
            rows.put(entity.getId(), entity);
            return 1;
        }

        @Override
        public int cancelIfActive(String id, String userId, Instant finishedAt, String errorMessage) {
            AgentRunEntity row = rows.get(id);
            if (row == null || !List.of("running", "queued", "waiting_approval", "waiting_async")
                    .contains(row.getStatus())) {
                return 0;
            }
            row.setStatus("cancelled");
            row.setFinishedAt(finishedAt);
            row.setErrorCode("USER_CANCELLED");
            row.setErrorMessage(errorMessage);
            return 1;
        }

        @Override
        public AgentRunEntity findById(String id) {
            return rows.get(id);
        }

        @Override
        public AgentRunEntity findLatestOpenBySession(String sessionId, String userId) {
            return rows.values().stream()
                    .filter(r -> sessionId.equals(r.getSessionId()))
                    .filter(r -> List.of("running", "queued", "waiting_user", "waiting_approval",
                            "waiting_async").contains(r.getStatus()))
                    .findFirst().orElse(null);
        }

        @Override
        public AgentRunEntity findByWaitId(String sessionId, String userId, String waitId) {
            return rows.values().stream()
                    .filter(r -> sessionId.equals(r.getSessionId()))
                    .filter(r -> r.getResultJson() != null
                            && r.getResultJson().contains("\"waitId\":\"" + waitId + "\""))
                    .findFirst().orElse(null);
        }

        @Override
        public int closeWaitingRun(String id, String userId, String expectedStatus,
                                   String resultJson, Instant finishedAt) {
            AgentRunEntity row = rows.get(id);
            if (row == null || !expectedStatus.equals(row.getStatus())) {
                return 0;
            }
            row.setStatus("succeeded");
            row.setResultJson(resultJson);
            row.setFinishedAt(finishedAt);
            return 1;
        }

        @Override
        public List<AgentRunEntity> findStaleByStatus(String status, Instant before, int limit) {
            return rows.values().stream()
                    .filter(r -> status.equals(r.getStatus()) && r.getStartedAt().isBefore(before))
                    .limit(limit).toList();
        }

        @Override
        public List<AgentRunEntity> findStaleRunnableByTrigger(String triggerKind, Instant before, int limit) {
            return rows.values().stream()
                    .filter(r -> triggerKind.equals(r.getTriggerKind())
                            && List.of("queued", "running").contains(r.getStatus())
                            && r.getStartedAt().isBefore(before))
                    .limit(limit).toList();
        }

        @Override
        public int claimStaleRedrive(String id, String userId, long redriveAtEpochMs, long staleBeforeEpochMs) {
            AgentRunEntity row = rows.get(id);
            if (row == null || !List.of("queued", "running").contains(row.getStatus())) {
                return 0;
            }
            Long last = redriveAt.get(id);
            if (last != null && last >= staleBeforeEpochMs) {
                return 0;
            }
            redriveAt.put(id, redriveAtEpochMs);
            row.setStatus("running");
            return 1;
        }

        @Override
        public List<AgentRunEntity> listByStatus(String status, int offset, int limit) {
            return rows.values().stream()
                    .filter(r -> status.equals(r.getStatus()))
                    .skip(Math.max(0, offset)).limit(Math.max(0, limit)).toList();
        }

        @Override
        public long countByStatus(String status) {
            return rows.values().stream().filter(r -> status.equals(r.getStatus())).count();
        }
    }

    private static final class FakeSessions implements AgentSessionRepository {
        AgentSessionEntity session;

        @Override
        public AgentSessionEntity findById(String id) {
            return session;
        }

        @Override
        public AgentSessionEntity findActive(String userId, String workspaceId) {
            return session;
        }

        @Override
        public List<AgentSessionEntity> listByWorkspace(String userId, String workspaceId) {
            return List.of();
        }

        @Override
        public int insert(AgentSessionEntity entity) {
            return 1;
        }

        @Override
        public int updateStatus(String id, String userId, String status, Instant updatedAt) {
            return 1;
        }

        @Override
        public int updateTitle(String id, String userId, String title, Instant updatedAt) {
            return 1;
        }

        @Override
        public int updateAi4jSessionId(String id, String userId, String ai4jSessionId, Instant updatedAt) {
            return 1;
        }

        @Override
        public int updateMetadataJson(String id, String userId, String metadataJson, Instant updatedAt) {
            return 1;
        }
    }
}
