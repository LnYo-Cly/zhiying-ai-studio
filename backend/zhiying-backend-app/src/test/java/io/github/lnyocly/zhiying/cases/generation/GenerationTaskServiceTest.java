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
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository;
import io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository;
import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;
import io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class GenerationTaskServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Map<String, Boolean> flags = new HashMap<>();
    private InMemoryGenerationTaskRepository repository;
    private GenerationTaskCaseImpl service;

    @BeforeEach
    void setUp() {
        repository = new InMemoryGenerationTaskRepository();
        service = new GenerationTaskCaseImpl(repository, objectMapper, featureFlags(), audit(), catalog(),
                () -> "user-1");
    }

    /** Catalog-driven video models: the enabled list is what create() validates against. */
    private ModelCatalogRepository catalog() {
        return new ModelCatalogRepository() {
            @Override
            public List<Map<String, Object>> listEnabled(String modality) {
                if (!"video".equals(modality)) return List.of();
                return List.of(
                        Map.of("id", "agnes-video-2.5-flash", "modality", "video"),
                        Map.of("id", "video-model-mini", "modality", "video"));
            }

            @Override
            public Map<String, Object> findById(String id) {
                return null;
            }

            @Override
            public String findMetadataJson(String id) {
                return "video-model-mini".equals(id) ? "{\"defaultResolution\":\"720p\"}" : null;
            }
        };
    }

    @Test
    void acceptsCatalogVideoModel() {
        GenerationTaskResponseDTO created = service.create(
                requestWithModel("shot_agnes", "城市屋顶", "agnes-video-2.5-flash", "idem-agnes"), "idem-agnes");

        assertEquals("queued", created.status());
        assertEquals("agnes-video-2.5-flash", created.model());
    }

    @Test
    void rejectsModelMissingFromCatalog() {
        GenerationRequestDTO request =
                requestWithModel("shot_unknown", "未知模型", "no-such-video-model", "idem-unknown");

        assertThrows(GenerationProblem.class, () -> service.create(request, "idem-unknown"));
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

    /** 画布只送 looseReferences；case 层归一成网关消费的 references[{url,refType}]。 */
    @Test
    void mapsLooseReferencesOntoStrictReferencesForTheGateway() throws Exception {
        GenerationRequestDTO request = request("shot_01", "回头");
        ArrayNode loose = (ArrayNode) request.referencePackage().get("looseReferences");
        loose.addObject().put("id", "node-1").put("type", "first_frame").put("uri", "https://cdn.example/a.png");
        loose.addObject().put("id", "node-2").put("type", "").put("uri", "https://cdn.example/b.png");
        loose.addObject().put("id", "node-3").put("type", "first_frame").put("uri", "");

        GenerationTaskResponseDTO created = service.create(request, "idem-01");

        com.fasterxml.jackson.databind.JsonNode references = objectMapper
                .readTree(repository.findById(created.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("references");
        assertEquals(2, references.size());
        assertEquals("https://cdn.example/a.png", references.get(0).path("url").asText());
        assertEquals("first_frame", references.get(0).path("refType").asText());
        assertEquals("reference", references.get(1).path("refType").asText());
    }

    /** shot 缺 resolution 时按模型目录 metadata.defaultResolution 注入。 */
    @Test
    void injectsCatalogDefaultResolutionWhenShotOmitsIt() throws Exception {
        GenerationTaskResponseDTO created = service.create(
                requestWithModel("shot_mini", "推近", "video-model-mini", "idem-mini"), "idem-mini");

        String resolution = objectMapper
                .readTree(repository.findById(created.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("shot").path("resolution").asText();
        assertEquals("720p", resolution);
    }

    @Test
    void keepsExplicitShotResolutionOverCatalogDefault() throws Exception {
        GenerationRequestDTO request = requestWithModel("shot_mini2", "推近", "video-model-mini", "idem-mini2");
        ((ObjectNode) request.referencePackage().get("shot")).put("resolution", "480p");

        GenerationTaskResponseDTO created = service.create(request, "idem-mini2");

        String resolution = objectMapper
                .readTree(repository.findById(created.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("shot").path("resolution").asText();
        assertEquals("480p", resolution);
    }

    @Test
    void leavesResolutionAbsentWhenCatalogHasNoDefault() throws Exception {
        GenerationTaskResponseDTO created = service.create(
                requestWithModel("shot_agnes2", "推近", "agnes-video-2.5-flash", "idem-agnes2"), "idem-agnes2");

        boolean hasResolution = objectMapper
                .readTree(repository.findById(created.taskId()).orElseThrow().requestPayloadJson())
                .path("referencePackage").path("shot").has("resolution");
        assertEquals(false, hasResolution);
    }

    @Test
    void agentIntentQueuesTaskAndMapsCatalogModel() {
        GenerationTaskResponseDTO task = service.createFromAgentIntent("ws_1", "agnes-video-2.5-flash", "一个转身镜头", "9:16", "ses_1:gen_a");

        assertEquals("queued", task.status());
        assertEquals("agnes-video-2.5-flash", task.model());
        assertEquals("ws_1", task.projectId());
    }

    @Test
    void agentIntentReplaysSameIntentKeyInsteadOfQueueingTwice() {
        GenerationTaskResponseDTO first = service.createFromAgentIntent("ws_1", "agnes-video-2.5-flash", "一个转身镜头", null, "ses_1:gen_a");
        GenerationTaskResponseDTO replay = service.createFromAgentIntent("ws_1", "agnes-video-2.5-flash", "一个转身镜头", null, "ses_1:gen_a");

        assertEquals(first.taskId(), replay.taskId());

        GenerationTaskResponseDTO other = service.createFromAgentIntent("ws_1", "agnes-video-2.5-flash", "一个转身镜头", null, "ses_1:gen_b");
        assertNotEquals(first.taskId(), other.taskId());
    }

    @Test
    void agentIntentDefaultsToAgnesVideoAndRejectsRetiredVocabulary() {
        assertEquals("agnes-video-2.5-flash",
                service.createFromAgentIntent("ws_1", null, "p", null, "k2").model());
        assertThrows(GenerationProblem.class,
                () -> service.createFromAgentIntent("ws_1", "kling-v2", "p", null, "k1"));
        assertThrows(GenerationProblem.class,
                () -> service.createFromAgentIntent("ws_1", "seedance", "p", null, "k3"));
    }

    @Test
    void returnsNotFoundForUnknownTask() {
        GenerationProblem problem = assertThrows(GenerationProblem.class, () -> service.get("gen_missing"));

        assertEquals("generation_task_not_found", problem.code());
    }

    @Test
    void writesAuthenticatedUserAsTaskOwner() {
        GenerationTaskResponseDTO created = service.create(request("shot_01", "回头"), "idem-01");

        assertEquals("user-1", repository.findById(created.taskId()).orElseThrow().ownerUserId());
    }

    /** 用户面 get 必须挡他人任务；一律 404 不泄露存在性。 */
    @Test
    void rejectsCrossUserReadWithNotFound() {
        repository.save(taskOwnedBy("gen_other", "user-2"));

        GenerationProblem problem = assertThrows(GenerationProblem.class, () -> service.get("gen_other"));

        assertEquals("generation_task_not_found", problem.code());
    }

    /** 历史无 owner 行视为遗留共享数据，仍可读。 */
    @Test
    void allowsReadOfLegacyTaskWithoutOwner() {
        repository.save(taskOwnedBy("gen_legacy", null));

        assertEquals("gen_legacy", service.get("gen_legacy").taskId());
    }

    private io.github.lnyocly.zhiying.domain.generation.model.GenerationTask taskOwnedBy(String taskId, String ownerUserId) {
        Instant now = Instant.now();
        return new io.github.lnyocly.zhiying.domain.generation.model.GenerationTask(
                taskId, "project_demo", "shot_x", "seedance", 1, "idem-x", "fp", "{}",
                ownerUserId, io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus.QUEUED,
                null, List.of(), null, now, now, null);
    }

    @Test
    void generationKillSwitchRejectsCreate() {
        flags.put(FeatureFlagCaseImpl.GENERATION_API, false);

        GenerationProblem problem = assertThrows(GenerationProblem.class,
                () -> service.create(request("shot_01", "回头"), "idem-01"));

        assertEquals("generation_api_disabled", problem.code());
    }

    private FeatureFlagCaseImpl featureFlags() {
        FeatureFlagRepository repo = new FeatureFlagRepository() {
            @Override
            public Boolean findOverride(String key) { return flags.get(key); }
            @Override
            public FeatureFlagEntity findByKey(String key) { return null; }
            @Override
            public List<FeatureFlagEntity> listAll() { return List.of(); }
            @Override
            public void upsert(String key, boolean enabled, String updatedBy, Instant now) { }
        };
        return new FeatureFlagCaseImpl(repo, true, true, true, true);
    }

    private AuditLogCaseImpl audit() {
        AuditLogRepository repo = new AuditLogRepository() {
            @Override
            public void insert(AuditLogEntity log) { }
            @Override
            public List<AuditLogEntity> list(String q, String actionPrefix, Instant from, Instant to, int limit, int offset) { return List.of(); }
            @Override
            public long count(String q, String actionPrefix, Instant from, Instant to) { return 0; }
        };
        return new AuditLogCaseImpl(repo, objectMapper, new SimpleMeterRegistry(), () -> null);
    }

    private GenerationRequestDTO request(String shotId, String prompt) {
        return requestWithModel(shotId, prompt, "agnes-video-2.5-flash", "idem-01");
    }

    private GenerationRequestDTO requestWithModel(String shotId, String prompt, String model, String idempotencyKey) {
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
        return new GenerationRequestDTO("generation-request.v1", "project_demo", idempotencyKey, model, 3, referencePackage);
    }
}
