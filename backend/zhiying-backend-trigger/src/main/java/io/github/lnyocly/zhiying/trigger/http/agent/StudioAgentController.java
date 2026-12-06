package io.github.lnyocly.zhiying.trigger.http.agent;

import io.github.lnyocly.zhiying.cases.agent.AgentRunEventBus;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentCase;
import io.github.lnyocly.zhiying.cases.composer.IComposerGenerationCase;
import io.github.lnyocly.zhiying.api.agent.dto.*;
import jakarta.annotation.PreDestroy;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.BooleanSupplier;

@RestController
@RequestMapping("/api/v1/studio")
public class StudioAgentController {

    private static final long EMITTER_TIMEOUT_MILLIS = 300_000L;
    private static final long PING_INTERVAL_SECONDS = 15;

    private final IStudioAgentCase studioAgentService;
    private final IComposerGenerationCase composerService;
    private final AgentRunEventBus runEventBus;
    // one virtual delivery thread per open SSE stream (inherently daemon, never blocks shutdown)
    private final ExecutorService streamWorkers = Executors.newThreadPerTaskExecutor(
            Thread.ofVirtual().name("agent-sse-", 1).factory());

    public StudioAgentController(IStudioAgentCase studioAgentService,
                                 IComposerGenerationCase composerService,
                                 AgentRunEventBus runEventBus) {
        this.studioAgentService = studioAgentService;
        this.composerService = composerService;
        this.runEventBus = runEventBus;
    }

    @PreDestroy
    void shutdownStreamWorkers() {
        streamWorkers.shutdownNow();
    }

    @GetMapping("/models")
    public List<ModelCatalogItemResponseDTO> models(
            @RequestParam(required = false) String modality,
            @RequestParam(required = false, defaultValue = "false") boolean composerCapabilities
    ) {
        return composerCapabilities ? composerService.listModels(modality) : studioAgentService.listModels(modality);
    }

    @PostMapping("/agent/sessions")
    public AgentSessionResponseDTO openSession(@Valid @RequestBody OpenSessionRequestDTO request) {
        return studioAgentService.openSession(request);
    }

    @GetMapping("/agent/sessions")
    public List<AgentSessionResponseDTO> listSessions(@RequestParam String workspaceId) {
        return studioAgentService.listSessions(workspaceId);
    }

    @GetMapping("/agent/sessions/{sessionId}")
    public AgentSessionResponseDTO getSession(@PathVariable String sessionId) {
        return studioAgentService.getSession(sessionId);
    }

    @PostMapping("/agent/sessions/{sessionId}/archive")
    public AgentSessionResponseDTO archive(@PathVariable String sessionId) {
        return studioAgentService.archiveSession(sessionId);
    }

    @PostMapping("/agent/sessions/{sessionId}/restore")
    public AgentSessionResponseDTO restore(@PathVariable String sessionId) {
        return studioAgentService.restoreSession(sessionId);
    }

    @PostMapping("/agent/sessions/{sessionId}/title")
    public AgentSessionResponseDTO rename(@PathVariable String sessionId,
                                          @RequestBody(required = false) RenameSessionRequestDTO request) {
        return studioAgentService.renameSession(sessionId, request == null ? null : request.title());
    }

    @GetMapping("/agent/sessions/{sessionId}/messages")
    public List<AgentMessageResponseDTO> messages(@PathVariable String sessionId) {
        return studioAgentService.listMessages(sessionId);
    }

    /** Session-level usage totals + last turn (Y3-PR1); owner-only. */
    @GetMapping("/agent/sessions/{sessionId}/usage")
    public AgentUsageResponseDTO usage(@PathVariable String sessionId) {
        return studioAgentService.getUsage(sessionId);
    }

    @GetMapping("/agent/sessions/{sessionId}/ask-user/pending")
    public List<Map<String, Object>> pendingAskUser(@PathVariable String sessionId) {
        return studioAgentService.listPendingAskUser(sessionId);
    }

    @PostMapping("/agent/sessions/{sessionId}/messages")
    public SendMessageResponseDTO send(@PathVariable String sessionId, @Valid @RequestBody SendMessageRequestDTO request) {
        return studioAgentService.sendMessage(sessionId, request);
    }

    @GetMapping("/agent/runs/{runId}")
    public AgentRunResponseDTO getRun(@PathVariable String runId) {
        return studioAgentService.getRun(runId);
    }

    /** Reattach after refresh: latest open run (running/queued/waiting_user) for a session. */
    @GetMapping("/agent/sessions/{sessionId}/open-run")
    public ResponseEntity<AgentRunResponseDTO> openRun(@PathVariable String sessionId) {
        AgentRunResponseDTO run = studioAgentService.findLatestOpenRun(sessionId);
        return run == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(run);
    }

    @PostMapping("/agent/runs/{runId}/cancel")
    public AgentRunResponseDTO cancelRun(@PathVariable String runId) {
        return studioAgentService.cancelRun(runId);
    }

    /** Open durable APPROVAL waits — the approval cards the host must resolve. */
    @GetMapping("/agent/sessions/{sessionId}/approvals/pending")
    public List<Map<String, Object>> pendingApprovals(@PathVariable String sessionId) {
        return studioAgentService.listPendingApprovals(sessionId);
    }

    /** The session's OPEN durable ASYNC_OPERATION wait ({waitId, taskId}), or 204. */
    @GetMapping("/agent/sessions/{sessionId}/async/pending")
    public ResponseEntity<Map<String, Object>> pendingAsync(@PathVariable String sessionId) {
        Map<String, Object> pending = studioAgentService.listPendingAsync(sessionId);
        return pending == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(pending);
    }

    /**
     * Deliver the user's decision into the durable APPROVAL wait. An approved
     * request_generation creates the task + freezes credits here; the same harness
     * execution then resumes on a resume_approval run.
     */
    @PostMapping("/agent/sessions/{sessionId}/approvals/{waitId}")
    public Map<String, Object> deliverApproval(@PathVariable String sessionId,
                                               @PathVariable String waitId,
                                               @Valid @RequestBody ApprovalDecisionRequestDTO request) {
        return studioAgentService.deliverApproval(sessionId, waitId, request);
    }

    @PostMapping("/agent/sessions/{sessionId}/approvals/{waitId}/quote")
    public Map<String, Object> quoteApproval(@PathVariable String sessionId,
                                             @PathVariable String waitId,
                                             @Valid @RequestBody ApprovalQuoteRequestDTO request) {
        return studioAgentService.quoteApproval(sessionId, waitId, request);
    }

    @PostMapping("/agent/ask-user/{askUserId}/answer")
    public SendMessageResponseDTO answerAskUser(@PathVariable String askUserId, @RequestBody AskUserAnswerRequestDTO request) {
        return studioAgentService.answerAskUser(askUserId, request == null ? new AskUserAnswerRequestDTO(null, null, null) : request);
    }

    /**
     * SSE stream of one run (contract §3/§10.2). Events carry incremental ids so a reconnect
     * with {@code Last-Event-ID} resumes exactly after the last delivered event. A run that
     * already finished before this process knew it (e.g. after a restart) falls back to a
     * synthetic summary stream from the persisted run row.
     */
    @GetMapping(path = "/agent/runs/{runId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events(@PathVariable String runId,
                             @RequestHeader(name = "Last-Event-ID", required = false) String lastEventId) {
        Map<String, Object> bundle = studioAgentService.getRunEventBundle(runId);
        AgentRunResponseDTO run = (AgentRunResponseDTO) bundle.get("run");
        long afterId = parseEventId(lastEventId);
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MILLIS);
        boolean dbTerminal = TERMINAL_RUN_STATUSES.contains(run.status());
        LinkedBlockingQueue<AgentRunEventBus.Entry> queue = new LinkedBlockingQueue<>();
        AgentRunEventBus.Subscription subscription =
                runEventBus.openSubscription(runId, afterId, !dbTerminal, queue::offer);

        if (!subscription.known() && dbTerminal) {
            streamSyntheticHistory(emitter, run, bundle);
            return emitter;
        }

        AtomicBoolean closed = new AtomicBoolean(false);
        AtomicReference<Thread> workerThread = new AtomicReference<>();
        ReentrantLock sendLock = new ReentrantLock();
        BooleanSupplier markClosed = () -> {
            if (!closed.compareAndSet(false, true)) {
                return false;
            }
            subscription.unsubscribe().run();
            Thread worker = workerThread.get();
            if (worker != null) {
                worker.interrupt();
            }
            return true;
        };
        emitter.onCompletion(() -> markClosed.getAsBoolean());
        emitter.onError(ex -> markClosed.getAsBoolean());
        emitter.onTimeout(() -> {
            if (markClosed.getAsBoolean()) {
                completeEmitter(emitter, sendLock);
            }
        });

        try {
            streamWorkers.execute(() -> {
                workerThread.set(Thread.currentThread());
                if (closed.get()) {
                    return;
                }
                try {
                    if (subscription.terminal()) {
                        for (AgentRunEventBus.Entry entry = queue.poll();
                             entry != null && !closed.get();
                             entry = queue.poll()) {
                            sendLocked(emitter, sendLock, closed, run, entry.type(),
                                    entry.payload() == null ? Map.of() : entry.payload(), entry.id());
                        }
                        if (markClosed.getAsBoolean()) {
                            completeEmitter(emitter, sendLock);
                        }
                        return;
                    }
                    while (!closed.get()) {
                        AgentRunEventBus.Entry entry = queue.poll(PING_INTERVAL_SECONDS, TimeUnit.SECONDS);
                        if (closed.get()) {
                            return;
                        }
                        if (entry == null) {
                            sendLocked(emitter, sendLock, closed, run, "ping", Map.of(), null);
                            continue;
                        }
                        sendLocked(emitter, sendLock, closed, run, entry.type(),
                                entry.payload() == null ? Map.of() : entry.payload(), entry.id());
                        if (AgentRunEventBus.TERMINAL_TYPES.contains(entry.type())) {
                            if (markClosed.getAsBoolean()) {
                                completeEmitter(emitter, sendLock);
                            }
                            return;
                        }
                    }
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                } catch (Exception ex) {
                    if (markClosed.getAsBoolean()) {
                        completeEmitterWithError(emitter, sendLock, ex);
                    }
                } finally {
                    markClosed.getAsBoolean();
                }
            });
        } catch (RuntimeException ex) {
            markClosed.getAsBoolean();
            throw ex;
        }
        return emitter;
    }

    private static final Set<String> TERMINAL_RUN_STATUSES =
            Set.of("succeeded", "failed", "cancelled", "waiting_user", "waiting_approval",
                    "waiting_async");

    /** Pre-bus terminal run (restart / old run): replay a minimal synthetic history, then close. */
    private void streamSyntheticHistory(SseEmitter emitter, AgentRunResponseDTO run, Map<String, Object> bundle) {
        streamWorkers.execute(() -> {
            try {
                send(emitter, run, "run.started", Map.of(), null);
                Object askUser = bundle.get("askUser");
                Object approval = bundle.get("approval");
                if (askUser != null) {
                    send(emitter, run, "ask_user.requested", Map.of("askUser", askUser), null);
                    send(emitter, run, "run.waiting_user",
                            Map.of("askUserId", ((Map<?, ?>) askUser).get("id")), null);
                } else if (approval != null) {
                    send(emitter, run, "approval.requested", Map.of("approval", approval), null);
                    send(emitter, run, "run.waiting_approval",
                            Map.of("waitId", ((Map<?, ?>) approval).get("waitId")), null);
                } else if (bundle.get("asyncOperation") instanceof Map<?, ?> asyncOp
                        && asyncOp.get("batchId") != null) {
                    send(emitter, run, "batch.submitted", Map.of(
                            "batchId", String.valueOf(asyncOp.get("batchId")),
                            "waitId", String.valueOf(asyncOp.get("waitId")),
                            "items", List.of()), null);
                    send(emitter, run, "run.waiting_async", Map.of(
                            "waitId", String.valueOf(asyncOp.get("waitId")),
                            "operationId", String.valueOf(asyncOp.get("batchId")),
                            "batchId", String.valueOf(asyncOp.get("batchId"))), null);
                } else if (bundle.get("asyncOperation") instanceof Map<?, ?> asyncOp) {
                    send(emitter, run, "generation.submitted", Map.of(
                            "waitId", String.valueOf(asyncOp.get("waitId")),
                            "taskId", String.valueOf(asyncOp.get("taskId"))), null);
                    send(emitter, run, "run.waiting_async", Map.of(
                            "waitId", String.valueOf(asyncOp.get("waitId")),
                            "operationId", String.valueOf(asyncOp.get("taskId"))), null);
                } else {
                    send(emitter, run, "run." + run.status(), Map.of(), null);
                }
                emitter.complete();
            } catch (Exception ex) {
                emitter.completeWithError(ex);
            }
        });
    }

    private static long parseEventId(String lastEventId) {
        if (lastEventId == null || lastEventId.isBlank()) return 0;
        try {
            return Long.parseLong(lastEventId.trim());
        } catch (NumberFormatException exception) {
            return 0;
        }
    }

    private static void sendLocked(SseEmitter emitter, ReentrantLock sendLock, AtomicBoolean closed,
                                   AgentRunResponseDTO run, String type,
                                   Map<String, Object> payload, Long eventId) throws IOException {
        sendLock.lock();
        try {
            if (closed.get()) {
                return;
            }
            send(emitter, run, type, payload, eventId);
        } finally {
            sendLock.unlock();
        }
    }

    private static void completeEmitter(SseEmitter emitter, ReentrantLock sendLock) {
        sendLock.lock();
        try {
            emitter.complete();
        } finally {
            sendLock.unlock();
        }
    }

    private static void completeEmitterWithError(SseEmitter emitter, ReentrantLock sendLock, Exception ex) {
        sendLock.lock();
        try {
            emitter.completeWithError(ex);
        } finally {
            sendLock.unlock();
        }
    }

    private static void send(SseEmitter emitter, AgentRunResponseDTO run, String type,
                             Map<String, Object> payload, Long eventId) throws IOException {
        Map<String, Object> event = new HashMap<>();
        event.put("schemaVersion", 1);
        event.put("runId", run.id());
        event.put("sessionId", run.sessionId());
        event.put("type", type);
        event.put("ts", Instant.now().toString());
        event.put("payload", payload);
        SseEmitter.SseEventBuilder builder = SseEmitter.event().name("message").data(event);
        if (eventId != null) {
            builder.id(String.valueOf(eventId));
        }
        emitter.send(builder);
    }
}
