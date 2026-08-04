package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.GenerationProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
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
    private GenerationTaskCaseImpl service;

    @BeforeEach
    void setUp() {
        service = new GenerationTaskCaseImpl(new InMemoryGenerationTaskRepository(), objectMapper, featureFlags(), audit());
    }

    @Test
    void createsQueuedTaskAndReadsItBack() {
        GenerationTaskResponseDTO created = service.create(request("shot_01", "回头"), "idem-01");

        assertEquals("generation-task.v1", created.schemaVersion());
        assertEquals("queued", created.status());
        assertEquals(created.taskId(), service.get(created.taskId()).taskId());
    }

    @Test
    void replaysEquivalentIdempotentRequest() {
        GenerationRequestDTO request = request("shot_01", "回头");

        GenerationTaskResponseDTO first = service.create(request, "idem-01");
        GenerationTaskResponseDTO replay = service.create(request, "idem-01");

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
        GenerationRequestDTO request = request("shot_01", "回头");
        ((ArrayNode) request.referencePackage().get("missingReferenceIds")).add("ref_missing");

        GenerationProblem problem = assertThrows(GenerationProblem.class, () -> service.create(request, "idem-01"));

        assertEquals("generation_invalid_reference", problem.code());
    }

    @Test
    void agentIntentQueuesTaskAndMapsCatalogModel() {
        GenerationTaskResponseDTO task = service.createFromAgentIntent("ws_1", "seedance-2.0", "一个转身镜头", "9:16", "ses_1:gen_a");

        assertEquals("queued", task.status());
        assertEquals("seedance", task.model());
        assertEquals("ws_1", task.projectId());
    }

    @Test
    void agentIntentReplaysSameIntentKeyInsteadOfQueueingTwice() {
        GenerationTaskResponseDTO first = service.createFromAgentIntent("ws_1", "seedance-2.0", "一个转身镜头", null, "ses_1:gen_a");
        GenerationTaskResponseDTO replay = service.createFromAgentIntent("ws_1", "seedance-2.0", "一个转身镜头", null, "ses_1:gen_a");

        assertEquals(first.taskId(), replay.taskId());

        GenerationTaskResponseDTO other = service.createFromAgentIntent("ws_1", "seedance-2.0", "一个转身镜头", null, "ses_1:gen_b");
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
        flags.put(FeatureFlagCaseImpl.GENERATION_API, false);

        GenerationProblem problem = assertThrows(GenerationProblem.class,
                () -> service.create(request("shot_01", "回头"), "idem-01"));

        assertEquals("generation_api_disabled", problem.code());
    }

    private FeatureFlagCaseImpl featureFlags() {
        return new FeatureFlagCaseImpl(flags::get, true, true, true, true);
    }

    private AuditLogCaseImpl audit() {
        return new AuditLogCaseImpl(log -> { }, objectMapper, new SimpleMeterRegistry(), () -> null);
    }

    private GenerationRequestDTO request(String shotId, String prompt) {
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
        return new GenerationRequestDTO("generation-request.v1", "project_demo", "idem-01", "seedance", 3, referencePackage);
    }
}
