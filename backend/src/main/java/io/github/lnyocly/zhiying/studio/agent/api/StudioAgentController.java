package io.github.lnyocly.zhiying.studio.agent.api;

import io.github.lnyocly.zhiying.studio.agent.app.StudioAgentService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;

@RestController
@RequestMapping("/api/v1/studio")
public class StudioAgentController {

    private final StudioAgentService studioAgentService;

    public StudioAgentController(StudioAgentService studioAgentService) {
        this.studioAgentService = studioAgentService;
    }

    @GetMapping("/models")
    public List<ModelCatalogItemResponse> models(@RequestParam(required = false) String modality) {
        return studioAgentService.listModels(modality);
    }

    @PostMapping("/agent/sessions")
    public AgentSessionResponse openSession(@Valid @RequestBody OpenSessionRequest request) {
        return studioAgentService.openSession(request);
    }

    @GetMapping("/agent/sessions")
    public List<AgentSessionResponse> listSessions(@RequestParam String workspaceId) {
        return studioAgentService.listSessions(workspaceId);
    }

    @GetMapping("/agent/sessions/{sessionId}")
    public AgentSessionResponse getSession(@PathVariable String sessionId) {
        return studioAgentService.getSession(sessionId);
    }

    @PostMapping("/agent/sessions/{sessionId}/archive")
    public AgentSessionResponse archive(@PathVariable String sessionId) {
        return studioAgentService.archiveSession(sessionId);
    }

    @GetMapping("/agent/sessions/{sessionId}/messages")
    public List<AgentMessageResponse> messages(@PathVariable String sessionId) {
        return studioAgentService.listMessages(sessionId);
    }

    @GetMapping("/agent/sessions/{sessionId}/ask-user/pending")
    public List<Map<String, Object>> pendingAskUser(@PathVariable String sessionId) {
        return studioAgentService.listPendingAskUser(sessionId);
    }

    @PostMapping("/agent/sessions/{sessionId}/messages")
    public SendMessageResponse send(@PathVariable String sessionId, @Valid @RequestBody SendMessageRequest request) {
        return studioAgentService.sendMessage(sessionId, request);
    }

    @GetMapping("/agent/runs/{runId}")
    public AgentRunResponse getRun(@PathVariable String runId) {
        return studioAgentService.getRun(runId);
    }

    /** Generation costs money, so the agent only proposes it; this is the user's explicit go-ahead. */
    @PostMapping("/agent/sessions/{sessionId}/generation-intents/{previewId}/confirm")
    public Map<String, Object> confirmGenerationIntent(
            @PathVariable String sessionId,
            @PathVariable String previewId
    ) {
        return studioAgentService.confirmGenerationIntent(sessionId, previewId);
    }

    @PostMapping("/agent/ask-user/{askUserId}/answer")
    public SendMessageResponse answerAskUser(@PathVariable String askUserId, @RequestBody AskUserAnswerRequest request) {
        return studioAgentService.answerAskUser(askUserId, request == null ? new AskUserAnswerRequest(null, null) : request);
    }

    @GetMapping(path = "/agent/runs/{runId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events(@PathVariable String runId) {
        Map<String, Object> bundle = studioAgentService.getRunEventBundle(runId);
        AgentRunResponse run = (AgentRunResponse) bundle.get("run");
        SseEmitter emitter = new SseEmitter(30_000L);
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                send(emitter, run, "run.started", Map.of());
                if (bundle.get("askUser") != null) {
                    send(emitter, run, "ask_user.requested", Map.of("askUser", bundle.get("askUser")));
                    send(emitter, run, "run.waiting_user", Map.of("askUserId", ((Map<?, ?>) bundle.get("askUser")).get("id")));
                } else {
                    send(emitter, run, "run." + run.status(), Map.of());
                }
                emitter.complete();
            } catch (Exception ex) {
                emitter.completeWithError(ex);
            }
        });
        return emitter;
    }

    private static void send(SseEmitter emitter, AgentRunResponse run, String type, Map<String, Object> payload) throws IOException {
        Map<String, Object> event = new HashMap<>();
        event.put("schemaVersion", 1);
        event.put("runId", run.id());
        event.put("sessionId", run.sessionId());
        event.put("type", type);
        event.put("ts", Instant.now().toString());
        event.put("payload", payload);
        emitter.send(SseEmitter.event().name("message").data(event));
    }
}
