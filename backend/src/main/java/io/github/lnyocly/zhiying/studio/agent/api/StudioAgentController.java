package io.github.lnyocly.zhiying.studio.agent.api;

import io.github.lnyocly.zhiying.studio.agent.app.StudioAgentService;
import io.github.lnyocly.zhiying.studio.agent.api.AskUserAnswerRequest;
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

    @PostMapping("/agent/sessions/{sessionId}/messages")
    public SendMessageResponse send(@PathVariable String sessionId, @Valid @RequestBody SendMessageRequest request) {
        return studioAgentService.sendMessage(sessionId, request);
    }

    @GetMapping("/agent/runs/{runId}")
    public AgentRunResponse getRun(@PathVariable String runId) {
        return studioAgentService.getRun(runId);
    }

    @PostMapping("/agent/ask-user/{askUserId}/answer")
    public SendMessageResponse answerAskUser(@PathVariable String askUserId, @RequestBody AskUserAnswerRequest request) {
        return studioAgentService.answerAskUser(askUserId, request == null ? new AskUserAnswerRequest(null, null) : request);
    }

    @GetMapping(path = "/agent/runs/{runId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events(@PathVariable String runId) {
        AgentRunResponse run = studioAgentService.getRun(runId);
        SseEmitter emitter = new SseEmitter(30_000L);
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                emitter.send(SseEmitter.event().name("message").data(Map.of(
                        "schemaVersion", 1,
                        "runId", run.id(),
                        "sessionId", run.sessionId(),
                        "type", "run.started",
                        "ts", run.startedAt().toString(),
                        "payload", Map.of()
                )));
                emitter.send(SseEmitter.event().name("message").data(Map.of(
                        "schemaVersion", 1,
                        "runId", run.id(),
                        "sessionId", run.sessionId(),
                        "type", "run." + run.status(),
                        "ts", (run.finishedAt() == null ? run.startedAt() : run.finishedAt()).toString(),
                        "payload", Map.of()
                )));
                emitter.complete();
            } catch (IOException ex) {
                emitter.completeWithError(ex);
            }
        });
        return emitter;
    }
}
