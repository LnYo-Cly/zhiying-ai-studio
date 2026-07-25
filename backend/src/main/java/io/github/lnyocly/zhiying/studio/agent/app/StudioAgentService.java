package io.github.lnyocly.zhiying.studio.agent.app;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.common.api.ApiProblem;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import io.github.lnyocly.zhiying.studio.agent.api.AgentMessageResponse;
import io.github.lnyocly.zhiying.studio.agent.api.AgentRunResponse;
import io.github.lnyocly.zhiying.studio.agent.api.AgentSessionResponse;
import io.github.lnyocly.zhiying.studio.agent.api.ModelCatalogItemResponse;
import io.github.lnyocly.zhiying.studio.agent.api.OpenSessionRequest;
import io.github.lnyocly.zhiying.studio.agent.api.SendMessageRequest;
import io.github.lnyocly.zhiying.studio.agent.api.SendMessageResponse;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentSessionEntity;
import io.github.lnyocly.zhiying.studio.agent.persistence.AgentSessionMapper;
import io.github.lnyocly.zhiying.studio.agent.persistence.ModelCatalogMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class StudioAgentService {

    private final CurrentUserService currentUserService;
    private final AgentSessionMapper sessionMapper;
    private final ModelCatalogMapper modelCatalogMapper;
    private final ObjectMapper objectMapper;

    /** v1 in-process run ledger; durable runs table filled in next slice with full ai4j loop. */
    private final ConcurrentHashMap<String, AgentRunResponse> runs = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, List<AgentMessageResponse>> messages = new ConcurrentHashMap<>();

    public StudioAgentService(
            CurrentUserService currentUserService,
            AgentSessionMapper sessionMapper,
            ModelCatalogMapper modelCatalogMapper,
            ObjectMapper objectMapper
    ) {
        this.currentUserService = currentUserService;
        this.sessionMapper = sessionMapper;
        this.modelCatalogMapper = modelCatalogMapper;
        this.objectMapper = objectMapper;
    }

    public List<ModelCatalogItemResponse> listModels(String modality) {
        return modelCatalogMapper.listEnabled(modality).stream().map(this::toModel).toList();
    }

    @Transactional
    public AgentSessionResponse openSession(OpenSessionRequest request) {
        String userId = currentUserService.userId();
        AgentSessionEntity existing = sessionMapper.findActive(userId, request.workspaceId());
        if (existing != null) {
            return toSession(existing);
        }

        String modelId = request.modelId() == null || request.modelId().isBlank() ? "minimax-m3" : request.modelId();
        Map<String, Object> model = modelCatalogMapper.findById(modelId);
        if (model == null || !Boolean.TRUE.equals(asBool(model.get("enabled")))) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "MODEL_DISABLED", "model not available: " + modelId, false);
        }

        Instant now = Instant.now();
        AgentSessionEntity entity = new AgentSessionEntity();
        entity.setId("ses_" + UUID.randomUUID().toString().replace("-", ""));
        entity.setUserId(userId);
        entity.setWorkspaceId(request.workspaceId());
        entity.setProjectId(request.projectId());
        entity.setTitle(request.title() == null || request.title().isBlank() ? "创作会话" : request.title());
        entity.setStatus("active");
        entity.setProviderId(String.valueOf(model.get("providerId")));
        entity.setModelId(String.valueOf(model.get("id")));
        entity.setProtocol(String.valueOf(model.get("protocol")));
        entity.setAi4jSessionId(null); // filled when ai4j runtime attaches
        entity.setMetadataJson("{}");
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        sessionMapper.insert(entity);
        messages.put(entity.getId(), new java.util.ArrayList<>());
        return toSession(entity);
    }

    public List<AgentSessionResponse> listSessions(String workspaceId) {
        String userId = currentUserService.userId();
        return sessionMapper.listByWorkspace(userId, workspaceId).stream().map(this::toSession).toList();
    }

    public AgentSessionResponse getSession(String sessionId) {
        return toSession(requireOwnedSession(sessionId));
    }

    @Transactional
    public AgentSessionResponse archiveSession(String sessionId) {
        AgentSessionEntity entity = requireOwnedSession(sessionId);
        Instant now = Instant.now();
        sessionMapper.updateStatus(entity.getId(), entity.getUserId(), "archived", now);
        entity.setStatus("archived");
        entity.setUpdatedAt(now);
        return toSession(entity);
    }

    public List<AgentMessageResponse> listMessages(String sessionId) {
        requireOwnedSession(sessionId);
        return List.copyOf(messages.getOrDefault(sessionId, List.of()));
    }

    public SendMessageResponse sendMessage(String sessionId, SendMessageRequest request) {
        AgentSessionEntity session = requireOwnedSession(sessionId);
        Instant now = Instant.now();

        Map<String, Object> content = new HashMap<>();
        content.put("text", request.text());
        if (request.attachments() != null) {
            content.put("attachments", request.attachments());
        }

        AgentMessageResponse userMessage = new AgentMessageResponse(
                "msg_" + UUID.randomUUID().toString().replace("-", ""),
                sessionId,
                "user",
                content,
                now
        );
        messages.computeIfAbsent(sessionId, key -> new java.util.ArrayList<>()).add(userMessage);

        String runId = "run_" + UUID.randomUUID().toString().replace("-", "");
        AgentRunResponse run = new AgentRunResponse(
                runId,
                sessionId,
                "queued",
                "user_message",
                null,
                null,
                now,
                null
        );
        runs.put(runId, run);

        // Dial-tone assistant placeholder until ModelRouter/ai4j loop lands.
        AgentMessageResponse assistant = new AgentMessageResponse(
                "msg_" + UUID.randomUUID().toString().replace("-", ""),
                sessionId,
                "assistant",
                Map.of(
                        "text", "已收到。模型运行时（ai4j " + session.getModelId() + " / " + session.getProtocol()
                                + "）正在接入；当前为协议占位回复，不会改动画布。",
                        "placeholder", true
                ),
                Instant.now()
        );
        messages.get(sessionId).add(assistant);
        AgentRunResponse finished = new AgentRunResponse(
                runId, sessionId, "succeeded", "user_message", null, null, now, Instant.now()
        );
        runs.put(runId, finished);

        return new SendMessageResponse(
                userMessage,
                finished,
                "/api/v1/studio/agent/runs/" + runId + "/events"
        );
    }

    public AgentRunResponse getRun(String runId) {
        AgentRunResponse run = runs.get(runId);
        if (run == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "RUN_NOT_FOUND", "run not found", false);
        }
        requireOwnedSession(run.sessionId());
        return run;
    }

    private AgentSessionEntity requireOwnedSession(String sessionId) {
        String userId = currentUserService.userId();
        AgentSessionEntity entity = sessionMapper.findById(sessionId);
        if (entity == null || !userId.equals(entity.getUserId())) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "SESSION_NOT_FOUND", "session not found", false);
        }
        return entity;
    }

    private AgentSessionResponse toSession(AgentSessionEntity entity) {
        return new AgentSessionResponse(
                entity.getId(),
                entity.getWorkspaceId(),
                entity.getProjectId(),
                entity.getTitle(),
                entity.getStatus(),
                entity.getProviderId(),
                entity.getModelId(),
                entity.getProtocol(),
                entity.getCreatedAt(),
                entity.getUpdatedAt(),
                entity.getLastMessageAt()
        );
    }

    private ModelCatalogItemResponse toModel(Map<String, Object> row) {
        Map<String, Object> metadata = Map.of();
        Object raw = row.get("metadataJson");
        if (raw instanceof String s && !s.isBlank()) {
            try {
                metadata = objectMapper.readValue(s, new TypeReference<>() {
                });
            } catch (Exception ignored) {
                metadata = Map.of();
            }
        }
        Integer ctx = null;
        Object cwt = row.get("contextWindowTokens");
        if (cwt instanceof Number n) {
            ctx = n.intValue();
        }
        return new ModelCatalogItemResponse(
                String.valueOf(row.get("id")),
                String.valueOf(row.get("modality")),
                String.valueOf(row.get("providerId")),
                String.valueOf(row.get("protocol")),
                String.valueOf(row.get("displayName")),
                ctx,
                Boolean.TRUE.equals(asBool(row.get("supportsVision"))),
                Boolean.TRUE.equals(asBool(row.get("supportsTools"))),
                Boolean.TRUE.equals(asBool(row.get("enabled"))),
                metadata
        );
    }

    private static Boolean asBool(Object value) {
        if (value instanceof Boolean b) return b;
        if (value == null) return false;
        return Boolean.parseBoolean(String.valueOf(value));
    }
}
