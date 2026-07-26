package io.github.lnyocly.zhiying.generation.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.common.api.GenerationProblem;
import io.github.lnyocly.zhiying.generation.api.GenerationRequest;
import io.github.lnyocly.zhiying.generation.api.GenerationTaskResponse;
import io.github.lnyocly.zhiying.generation.persistence.InMemoryGenerationTaskRepository;
import io.github.lnyocly.zhiying.ops.application.AuditLogService;
import io.github.lnyocly.zhiying.ops.application.FeatureFlagService;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class GenerationTaskServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, Boolean> flags = new HashMap<>();
    private GenerationTaskService service;

    @BeforeEach
    void setUp() {
        service = new GenerationTaskService(new InMemoryGenerationTaskRepository(), objectMapper, featureFlags(), audit());
    }

    @Test
    void createsQueuedTaskAndReadsItBack() {
        GenerationTaskResponse created = service.create(request("shot_01", "回头"), "idem-01");

        assertEquals("generation-task.v1", created.schemaVersion());
        assertEquals("queued", created.status().value());
        assertEquals(created.taskId(), service.get(created.taskId()).taskId());
    }

    @Test
    void replaysEquivalentIdempotentRequest() {
        GenerationRequest request = request("shot_01", "回头");

        GenerationTaskResponse first = service.create(request, "idem-01");
        GenerationTaskResponse replay = service.create(request, "idem-01");

        assertEquals(first.taskId(), replay.taskId());
    }

    @Test
    void rejectsIdempotencyKeyReuseForDifferentRequest() {
        service.create(request("shot_01", "回头"), "idem-01");

        GenerationProblem problem = assertThrows(
                GenerationProblem.class,
                () -> service.create(request("shot_01", "向前走"), "idem-01")
        );

        assertEquals("generation_idempotency_conflict", problem.code());
    }

    @Test
    void rejectsUnresolvedReferencesBeforeProviderBoundary() {
        GenerationRequest request = request("shot_01", "回头");
        ((ArrayNode) request.referencePackage().get("missingReferenceIds")).add("ref_missing");

        GenerationProblem problem = assertThrows(GenerationProblem.class, () -> service.create(request, "idem-01"));

        assertEquals("generation_invalid_reference", problem.code());
    }

    @Test
    void agentIntentQueuesTaskAndMapsCatalogModel() {
        GenerationTaskResponse task = service.createFromAgentIntent("ws_1", "seedance-2.0", "一个转身镜头", "9:16", "ses_1:gen_a");

        assertEquals("queued", task.status().value());
        assertEquals("seedance", task.model());
        assertEquals("ws_1", task.projectId());
    }

    @Test
    void agentIntentReplaysSameIntentKeyInsteadOfQueueingTwice() {
        GenerationTaskResponse first = service.createFromAgentIntent("ws_1", "seedance-2.0", "一个转身镜头", null, "ses_1:gen_a");
        GenerationTaskResponse replay = service.createFromAgentIntent("ws_1", "seedance-2.0", "一个转身镜头", null, "ses_1:gen_a");

        assertEquals(first.taskId(), replay.taskId());

        GenerationTaskResponse other = service.createFromAgentIntent("ws_1", "seedance-2.0", "一个转身镜头", null, "ses_1:gen_b");
        assertNotEquals(first.taskId(), other.taskId());
    }

    @Test
    void agentIntentFallsBackToSeedanceForUnknownModelAndKeepsKling() {
        assertEquals("kling", service.createFromAgentIntent("ws_1", "kling-v2", "p", null, "k1").model());
        assertEquals("seedance", service.createFromAgentIntent("ws_1", null, "p", null, "k2").model());
        assertEquals("seedance", service.createFromAgentIntent("ws_1", "gpt-image-2", "p", null, "k3").model());
    }

    @Test
    void returnsNotFoundForUnknownTask() {
        GenerationProblem problem = assertThrows(GenerationProblem.class, () -> service.get("gen_missing"));

        assertEquals("generation_task_not_found", problem.code());
    }

    @Test
    void generationKillSwitchRejectsCreate() {
        flags.put(FeatureFlagService.GENERATION_API, false);

        GenerationProblem problem = assertThrows(GenerationProblem.class,
                () -> service.create(request("shot_01", "回头"), "idem-01"));

        assertEquals("generation_api_disabled", problem.code());
    }

    private FeatureFlagService featureFlags() {
        return new FeatureFlagService(flags::get, true, true, true, true);
    }

    private AuditLogService audit() {
        return new AuditLogService(log -> 1, objectMapper, new SimpleMeterRegistry());
    }

    private GenerationRequest request(String shotId, String prompt) {
        ObjectNode referencePackage = objectMapper.createObjectNode();
        ObjectNode shot = referencePackage.putObject("shot");
        shot.put("id", shotId);
        shot.put("prompt", prompt);
        shot.put("targetSeconds", 5);
        referencePackage.putArray("characters");
        referencePackage.putObject("scene");
        referencePackage.putArray("looseReferences");
        referencePackage.putObject("continuity");
        referencePackage.putArray("missingReferenceIds");
        return new GenerationRequest("generation-request.v1", "project_demo", "idem-01", "seedance", 3, referencePackage);
    }
}
