package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.cases.billing.ByokCatalogScope;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentSessionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

/**
 * H4 durable ASYNC_OPERATION wait handling: the generation worker delivers a
 * terminal task result into the parked wait (CAS-fenced, idempotent), and the
 * sweeper reconciles runs whose harness execution was stranded mid-flight
 * (delivered-but-never-resumed READY executions, expired-lease UNKNOWN zombies).
 */
final class StudioAgentAsyncSupport {

    private static final Logger log = LoggerFactory.getLogger(StudioAgentAsyncSupport.class);
    /** Stale grace: twice the harness default lease so a live worker is never swept. */
    static final long STALE_GRACE_MS = 120_000L;
    private static final int SWEEP_LIMIT = 50;

    private final AgentSessionRepository sessions;
    private final AgentRunRepository runs;
    private final AgentRuntimePort reactGateway;
    private final ModelCatalogRepository modelCatalog;
    private final UserProviderCredentialRepository userCredentials;
    private final StudioAgentPayloadMapper payloads;
    private final StudioAgentTurnRunner turnRunner;
    /** Batch lifecycle events (batch.completed) ride the continuation run's stream. */
    private final AgentRunEventBus bus;
    /** Post-commit turn submission owned by the case impl (executor + tx sync). */
    private final Consumer<Runnable> turnSubmitter;

    StudioAgentAsyncSupport(AgentSessionRepository sessions, AgentRunRepository runs,
                            AgentRuntimePort reactGateway, ModelCatalogRepository modelCatalog,
                            UserProviderCredentialRepository userCredentials,
                            StudioAgentPayloadMapper payloads, StudioAgentTurnRunner turnRunner,
                            AgentRunEventBus bus, Consumer<Runnable> turnSubmitter) {
        this.sessions = sessions;
        this.runs = runs;
        this.reactGateway = reactGateway;
        this.modelCatalog = modelCatalog;
        this.userCredentials = userCredentials;
        this.payloads = payloads;
        this.turnRunner = turnRunner;
        this.bus = bus;
        this.turnSubmitter = turnSubmitter;
    }

    /** Pending async view for hydration: {waitId, taskId} of the OPEN async wait, or null. */
    Map<String, Object> pendingAsync(AgentSessionEntity session) {
        Map<String, Object> wait = reactGateway.findOpenAsyncWait(session.getId());
        if (wait == null) {
            return null;
        }
        Map<String, Object> out = new HashMap<>();
        out.put("waitId", wait.get("waitId"));
        out.put("taskId", wait.get("operationId"));
        out.put("executionId", wait.get("executionId"));
        return out;
    }

    /**
     * Worker wake: the generation task reached a terminal state. The parked run's
     * CAS close is the FIRST write — a concurrent duplicate delivery observes 0 rows
     * and replays nothing. The resume turn itself runs on the turn executor so the
     * resumed slice keeps SSE fan-out and message bookkeeping.
     *
     * @return true when an agent wait owned this taskId (delivered or already resolved).
     */
    boolean deliverAsyncOperationResult(String taskId, Map<String, Object> taskResult) {
        Map<String, Object> wait = reactGateway.findAsyncWaitByOperationId(taskId);
        if (wait == null) {
            return false;
        }
        String sessionId = String.valueOf(wait.get("sessionId"));
        String waitId = String.valueOf(wait.get("waitId"));
        AgentSessionEntity session = sessionId == null ? null : sessions.findById(sessionId);
        if (session == null) {
            // Wait is still durable; the sweeper reconciles the orphaned run state.
            log.warn("async delivery: session {} gone for wait {}", sessionId, waitId);
            return true;
        }
        AgentRunEntity parked = runs.findByWaitId(sessionId, session.getUserId(), waitId);
        if (parked != null && !"waiting_async".equals(parked.getStatus())) {
            return true; // second delivery of an already-closed wait — idempotent no-op
        }
        // A batch waits on its batchId; the per-item taskIds stay in the summary payload.
        Object batchId = taskResult.get("batchId");
        Map<String, Object> delivery = new HashMap<>(taskResult);
        delivery.put("waitId", waitId);
        if (batchId == null) {
            delivery.put("taskId", taskId);
        }

        String resumeRunId = payloads.id("run");
        Instant now = Instant.now();
        if (parked != null) {
            int closed = runs.closeWaitingRun(parked.getId(), parked.getUserId(), "waiting_async",
                    payloads.writeJson(Map.of(
                            "waitId", waitId, "taskId", taskId,
                            "delivered", true, "resumedByRunId", resumeRunId)), now);
            if (closed == 0) {
                return true;
            }
        }

        AgentRunEntity run = new AgentRunEntity();
        run.setId(resumeRunId);
        run.setSessionId(session.getId());
        run.setUserId(session.getUserId());
        run.setStatus("queued");
        run.setTriggerKind("resume_async");
        run.setRequestJson(payloads.writeJson(batchId == null
                ? Map.of("waitId", waitId, "taskId", taskId)
                : Map.of("waitId", waitId, "batchId", batchId)));
        run.setResultJson("{}");
        run.setStartedAt(now);
        runs.insert(run);

        if (batchId != null) {
            bus.publish(resumeRunId, "batch.completed", Map.of(
                    "batchId", batchId,
                    "summary", taskResult.getOrDefault("summary", Map.of()),
                    "items", taskResult.getOrDefault("items", List.of())));
        }
        int chatCost = modelCreditCost(session.getUserId(), session.getModelId());
        turnSubmitter.accept(() -> turnRunner.runAsyncResume(session, run, delivery, chatCost, List.of()));
        return true;
    }

    /**
     * Zombie sweep. Two stale shapes exist:
     *  - a `waiting_async` run whose wait resolved (DELIVERED without resume, or
     *    CANCELLED/absent) — resume the READY execution or close the run;
     *  - a durable resume run (`resume_async` or approval's `resume_approval`) left
     *    queued/running after a crash — re-drive READY, reconcile UNKNOWN to FAILED,
     *    re-park WAITING, or close terminal drift.
     */
    int sweepStaleRuns() {
        Instant cutoff = Instant.now().minusMillis(STALE_GRACE_MS);
        int swept = 0;
        for (AgentRunEntity run : runs.findStaleByStatus("waiting_async", cutoff, SWEEP_LIMIT)) {
            swept += sweepWaitingAsync(run);
        }
        for (String triggerKind : List.of("resume_async", "resume_approval")) {
            for (AgentRunEntity run : runs.findStaleRunnableByTrigger(triggerKind, cutoff, SWEEP_LIMIT)) {
                swept += sweepStaleResume(run);
            }
        }
        return swept;
    }

    private int sweepWaitingAsync(AgentRunEntity run) {
        Object rawWaitId = payloads.readJson(run.getResultJson()).get("waitId");
        String waitId = rawWaitId == null ? null : String.valueOf(rawWaitId);
        String waitStatus = waitId == null ? null
                : reactGateway.waitStatus(run.getSessionId(), waitId);
        if ("OPEN".equals(waitStatus)) {
            return 0; // still parked — the generation worker owns the wake
        }
        if ("DELIVERED".equals(waitStatus)) {
            // Delivered but never resumed (crash between delivery and inline run):
            // the execution is READY — close the parked run and drive a resume turn.
            AgentSessionEntity session = sessions.findById(run.getSessionId());
            String resumeRunId = payloads.id("run");
            int closed = runs.closeWaitingRun(run.getId(), run.getUserId(), "waiting_async",
                    payloads.writeJson(Map.of("waitId", waitId, "resumedByRunId", resumeRunId,
                            "swept", true)), Instant.now());
            if (closed == 0 || session == null) {
                return 1;
            }
            AgentRunEntity resumeRun = new AgentRunEntity();
            resumeRun.setId(resumeRunId);
            resumeRun.setSessionId(run.getSessionId());
            resumeRun.setUserId(run.getUserId());
            resumeRun.setStatus("queued");
            resumeRun.setTriggerKind("resume_async");
            resumeRun.setRequestJson(payloads.writeJson(Map.of("waitId", waitId, "swept", true)));
            resumeRun.setResultJson("{}");
            resumeRun.setStartedAt(Instant.now());
            runs.insert(resumeRun);
            int chatCost = modelCreditCost(session.getUserId(), session.getModelId());
            turnSubmitter.accept(() -> turnRunner.runExecutionResume(session, resumeRun,
                    chatCost, List.of()));
            return 1;
        }
        // CANCELLED or absent: the wait is gone — close the run so it cannot hang.
        runs.cancelIfActive(run.getId(), run.getUserId(), Instant.now(),
                "async wait resolved without resume");
        return 1;
    }

    private int sweepStaleResume(AgentRunEntity run) {
        AgentSessionEntity session = sessions.findById(run.getSessionId());
        if (session == null) {
            return 0;
        }
        Map<String, Object> info = reactGateway.latestExecutionInfo(run.getSessionId());
        String status = info == null ? null : String.valueOf(info.get("status"));
        if ("READY".equals(status)) {
            // One re-drive per grace window: the CAS stamp keeps two sweepers (or a
            // repeated tick) from submitting the same resumed turn twice.
            long nowMs = Instant.now().toEpochMilli();
            if (runs.claimStaleRedrive(run.getId(), run.getUserId(), nowMs,
                    nowMs - STALE_GRACE_MS) == 0) {
                return 0;
            }
            int chatCost = modelCreditCost(session.getUserId(), session.getModelId());
            turnSubmitter.accept(() -> turnRunner.runExecutionResume(session, run, chatCost, List.of()));
            return 1;
        }
        if ("RUNNING".equals(status)) {
            // Probe: an expired lease marks the execution UNKNOWN on the next claim.
            try {
                reactGateway.resumeExecution(minimalRequest(session, run), null);
            } catch (AgentRuntimePort.ExecutionConflictException | IllegalStateException ignored) {
            }
            info = reactGateway.latestExecutionInfo(run.getSessionId());
            status = info == null ? null : String.valueOf(info.get("status"));
            if ("RUNNING".equals(status)) {
                return 0; // live worker still holds the lease
            }
        }
        if ("UNKNOWN".equals(status)) {
            String executionId = String.valueOf(info.get("executionId"));
            try {
                reactGateway.reconcileExecution(run.getSessionId(), executionId, "FAILED",
                        "zombie execution: lease expired with unreconciled side effects");
            } catch (RuntimeException exception) {
                log.warn("async sweep: reconcile failed for {}: {}", executionId, exception.toString());
            }
            closeFailed(run, "AGENT_LOOP_ERROR", "execution lost its lease and was reconciled");
            return 1;
        }
        if ("WAITING".equals(status)) {
            // The resumed slice re-parked (e.g. a second generation request): restore
            // the run's parked state so the worker/approvals path can wake it again.
            Map<String, Object> asyncWait = reactGateway.findOpenAsyncWait(run.getSessionId());
            if (asyncWait != null) {
                run.setStatus("waiting_async");
                run.setResultJson(payloads.writeJson(Map.of(
                        "waitId", String.valueOf(asyncWait.get("waitId")),
                        "operationId", String.valueOf(asyncWait.get("operationId")),
                        "taskId", String.valueOf(asyncWait.get("operationId")))));
                run.setFinishedAt(null);
                runs.finish(run);
                return 1;
            }
            // Re-parked on an APPROVAL wait (the resume asked for another tool): put the
            // run back on the approval card instead of leaving it resumable forever.
            List<Map<String, Object>> approvals = reactGateway.listPendingApprovals(run.getSessionId());
            if (approvals == null || approvals.isEmpty()) {
                return 0; // parked on a non-async/approval wait — ask_user path owns it
            }
            Map<String, Object> approval = approvals.get(0);
            run.setStatus("waiting_approval");
            run.setResultJson(payloads.writeJson(Map.of(
                    "waitId", textOrEmpty(approval.get("waitId")),
                    "toolName", textOrEmpty(approval.get("toolName")),
                    "callId", textOrEmpty(approval.get("callId")))));
            run.setFinishedAt(null);
            runs.finish(run);
            return 1;
        }
        // Terminal drift: execution finished without the run row observing it.
        if ("SUCCEEDED".equals(status)) {
            run.setStatus("succeeded");
            run.setResultJson(payloads.writeJson(Map.of(
                    "text", info.get("outputText") == null ? "" : info.get("outputText"),
                    "live", true, "runtime", "react", "swept", true)));
        } else {
            closeFailed(run, "AGENT_LOOP_ERROR",
                    info == null ? "execution missing" : String.valueOf(info.get("status")));
            return 1;
        }
        run.setFinishedAt(Instant.now());
        runs.finish(run);
        return 1;
    }

    private void closeFailed(AgentRunEntity run, String code, String message) {
        run.setStatus("failed");
        run.setErrorCode(code);
        run.setErrorMessage(message);
        run.setResultJson(payloads.writeJson(Map.of("error", message, "swept", true)));
        run.setFinishedAt(Instant.now());
        runs.finish(run);
    }

    /** Minimal request for a headless resume probe — no live slice registration. */
    private AgentRuntimePort.ChatRequest minimalRequest(AgentSessionEntity session, AgentRunEntity run) {
        return new AgentRuntimePort.ChatRequest(session.getAi4jSessionId(), session.getUserId(),
                session.getWorkspaceId(), session.getId(), run.getId(), null, null, null,
                null, null, null);
    }

    private static String textOrEmpty(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private int modelCreditCost(String userId, String catalogModelId) {
        if (catalogModelId == null || catalogModelId.isBlank()) return 1;
        Map<String, Object> model = modelCatalog.findById(catalogModelId);
        if (model == null) return 1;
        // BYOK：模型全部可服务渠道走用户密钥 → 异步续跑同样不扣平台积分。
        Set<String> covered = userCredentials == null
                ? Set.of() : userCredentials.enabledPlatformCodes(userId);
        if (ByokCatalogScope.userScoped(catalogModelId, modelCatalog.enabledRoutePlatformCodes(), covered)) {
            return 0;
        }
        Object cost = model.get("creditCost");
        return cost instanceof Number n ? n.intValue() : 1;
    }
}
