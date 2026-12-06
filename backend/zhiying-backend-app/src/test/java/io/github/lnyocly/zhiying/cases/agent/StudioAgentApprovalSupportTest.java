package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationCandidateResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationBilling;
import io.github.lnyocly.zhiying.cases.generation.GenerationCreation;
import io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchCase;
import io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchPreflight;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationBatchRepository;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchEntity;
import io.github.lnyocly.zhiying.domain.generation.model.entity.GenerationBatchItemEntity;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationTerminalEffects;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentApprovalResolutionRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentMessageRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentApprovalResolutionEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository.InMemoryGenerationTaskRepository;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * APPROVAL wait 终态落账：deliverApproval 把 approved/rejected 决议写进
 * agent_approval_resolution（含宿主 ops 应用回执），取消挂起 run 记 cancelled；
 * 重复投递不重复落行。支撑对象用内存 fake 装配，验证 Case 层写路径。
 */
class StudioAgentApprovalSupportTest {

    private static final String OPS_ARGS =
            "{\"summary\":\"两刀\",\"ops\":[{\"kind\":\"timeline.split\",\"nodeId\":\"n1\",\"at\":2},"
                    + "{\"kind\":\"timeline.removeClips\",\"nodeId\":\"n1\",\"payload\":{\"clipIds\":[\"clip_gone\"]}}]}";

    private final FakeRuns runs = new FakeRuns();
    private final FakeResolutions resolutions = new FakeResolutions();
    private final List<Runnable> submitted = new ArrayList<>();
    private static final String GEN_ARGS =
            "{\"modality\":\"video\",\"modelId\":\"video-model\",\"prompt\":\"转身镜头\",\"aspectRatio\":\"9:16\"}";
    private static final String BATCH_ARGS =
            "{\"items\":[{\"modality\":\"video\",\"modelId\":\"video-model\",\"prompt\":\"镜头1\","
                    + "\"spec\":{\"aspectRatio\":\"9:16\",\"count\":1}},"
                    + "{\"modality\":\"video\",\"modelId\":\"video-model\",\"prompt\":\"镜头2\","
                    + "\"spec\":{\"aspectRatio\":\"9:16\",\"count\":1}}]}";

    private final Map<String, Object> approvalWait = Map.of(
            "waitId", "w_1", "executionId", "exe_1", "sessionId", "ses_1",
            "toolName", "workspace_propose_ops", "callId", "call_1",
            "arguments", OPS_ARGS, "createdAtEpochMs", 1_700_000_000_000L);

    private final Map<String, Object> generationWait = Map.of(
            "waitId", "w_gen", "executionId", "exe_2", "sessionId", "ses_1",
            "toolName", "request_generation", "callId", "call_2",
            "arguments", GEN_ARGS, "createdAtEpochMs", 1_700_000_000_000L);

    private final Map<String, Object> batchWait = Map.of(
            "waitId", "w_batch", "executionId", "exe_3", "sessionId", "ses_1",
            "toolName", "request_generation", "callId", "call_3",
            "arguments", BATCH_ARGS, "createdAtEpochMs", 1_700_000_000_000L);

    private final Map<String, Map<String, Object>> waitsById =
            Map.of("w_1", approvalWait, "w_gen", generationWait, "w_batch", batchWait);

    private final AgentRuntimePort gateway = (AgentRuntimePort) Proxy.newProxyInstance(
            getClass().getClassLoader(), new Class<?>[] { AgentRuntimePort.class },
            (proxy, method, args) -> switch (method.getName()) {
                case "findApprovalWait" -> waitsById.get(String.valueOf(args[1]));
                case "listPendingApprovals" -> List.of(approvalWait);
                default -> throw new UnsupportedOperationException(method.getName());
            });

    private StudioAgentApprovalSupport support() {
        return new StudioAgentApprovalSupport(fakeMessages(), runs, resolutions, gateway,
                null, null, zeroCostCatalog(), null, null,
                new StudioAgentPayloadMapper(new ObjectMapper()), null, submitted::add);
    }

    private static ModelCatalogRepository zeroCostCatalog() {
        // creditCost=0 时 deliverApproval 跳过余额校验，creditService 允许为 null。
        return (ModelCatalogRepository) Proxy.newProxyInstance(
                StudioAgentApprovalSupportTest.class.getClassLoader(),
                new Class<?>[] { ModelCatalogRepository.class },
                (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> Map.of("creditCost", 0);
                    case "enabledRoutePlatformCodes" -> Map.of();
                    default -> null;
                });
    }

    private static AgentMessageRepository fakeMessages() {
        return (AgentMessageRepository) Proxy.newProxyInstance(
                StudioAgentApprovalSupportTest.class.getClassLoader(),
                new Class<?>[] { AgentMessageRepository.class },
                (proxy, method, args) -> "insert".equals(method.getName()) ? 1 : List.of());
    }

    private AgentSessionEntity session() {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId("ses_1");
        session.setUserId("u_1");
        session.setWorkspaceId("ws_1");
        session.setModelId("model_a");
        session.setAi4jSessionId("ai4j_ses_1");
        return session;
    }

    private AgentRunEntity parkedApprovalRun() {
        AgentRunEntity run = new AgentRunEntity();
        run.setId("run_parked");
        run.setSessionId("ses_1");
        run.setUserId("u_1");
        run.setStatus("waiting_approval");
        run.setTriggerKind("user_message");
        run.setResultJson("{\"waitId\":\"w_1\"}");
        run.setStartedAt(Instant.now().minusSeconds(60));
        runs.rows.put(run.getId(), run);
        return run;
    }

    @Test
    void approveRecordsApprovedResolutionWithOpsReceipt() {
        AgentRunEntity parked = parkedApprovalRun();
        Map<String, Object> result = support().deliverApproval(session(), "w_1",
                new ApprovalDecisionRequestDTO("approve", "看着不错", null,
                        1, 1, List.of("timeline.removeClips")));

        assertEquals("approve", result.get("decision"));
        assertEquals("succeeded", parked.getStatus(), "parked run is closed by the CAS fence");
        AgentRunEntity resume = runs.rows.values().stream()
                .filter(r -> "resume_approval".equals(r.getTriggerKind())).findFirst().orElse(null);
        assertNotNull(resume, "the decision mints a resume_approval run");
        assertEquals(1, submitted.size(), "the resume turn is submitted once");

        assertEquals(1, resolutions.rows.size());
        AgentApprovalResolutionEntity row = resolutions.rows.values().iterator().next();
        assertEquals("w_1", row.getWaitId());
        assertEquals("approved", row.getVerdict());
        assertEquals("ses_1", row.getSessionId());
        assertEquals("u_1", row.getUserId());
        assertEquals("run_parked", row.getRunId());
        assertEquals(resume.getId(), row.getResumeRunId());
        assertEquals("workspace_propose_ops", row.getToolName());
        assertEquals("call_1", row.getCallId());
        assertEquals(OPS_ARGS, row.getArgumentsJson(), "the approved payload is preserved verbatim");
        assertEquals("看着不错", row.getNote());
        assertEquals(Integer.valueOf(1), row.getOpsApplied());
        assertEquals(Integer.valueOf(1), row.getOpsSkipped());
        assertEquals("[\"timeline.removeClips\"]", row.getSkippedKindsJson());
        assertEquals("u_1", row.getDecidedBy());
        assertEquals(Instant.ofEpochMilli(1_700_000_000_000L), row.getWaitCreatedAt());
        assertNotNull(row.getResolvedAt());
    }

    @Test
    void rejectRecordsRejectedResolution() {
        parkedApprovalRun();
        support().deliverApproval(session(), "w_1",
                new ApprovalDecisionRequestDTO("reject", null, null, null, null, null));

        AgentApprovalResolutionEntity row = resolutions.rows.get("w_1");
        assertNotNull(row);
        assertEquals("rejected", row.getVerdict());
        assertNull(row.getOpsApplied());
        assertNull(row.getOpsSkipped());
        assertNull(row.getSkippedKindsJson());
        assertNotNull(row.getResumeRunId(), "a rejection also mints a resume run");
    }

    @Test
    void restrictedEditorCannotApproveButCanStillRejectItsOwnWait() {
        parkedApprovalRun();
        AgentSessionEntity restrictedSession = session();
        restrictedSession.setProjectId("prj_1");

        ApiProblem denied = assertThrows(ApiProblem.class, () -> restrictedSupport().deliverApproval(
                restrictedSession, "w_1", new ApprovalDecisionRequestDTO("approve", null, null, null, null, null)));

        assertEquals("project_action_restricted", denied.code());
        assertTrue(resolutions.rows.isEmpty(), "被策略拦下的批准不得留下决议行");
        assertEquals("waiting_approval", runs.rows.get("run_parked").getStatus(), "挂起等待保持可再次投递");

        Map<String, Object> rejected = restrictedSupport().deliverApproval(restrictedSession, "w_1",
                new ApprovalDecisionRequestDTO("reject", null, null, null, null, null));
        assertEquals("reject", rejected.get("decision"));
        assertEquals("rejected", resolutions.rows.get("w_1").getVerdict());
    }

    @Test
    void restrictedEditorCannotApproveVideoGenerationWhenTheVideoSwitchIsOff() {
        parkedGenerationRun();
        AgentSessionEntity restrictedSession = session();
        restrictedSession.setProjectId("prj_1");

        ApiProblem denied = assertThrows(ApiProblem.class, () -> restrictedSupport().deliverApproval(
                restrictedSession, "w_gen", new ApprovalDecisionRequestDTO("approve", null, null, null, null, null)));

        assertEquals("project_action_restricted", denied.code());
        assertTrue(resolutions.rows.isEmpty());
    }

    private StudioAgentApprovalSupport restrictedSupport() {
        ProjectAccessGuard guard = new ProjectAccessGuard(new RestrictedProjects(), () -> "u_1");
        return new StudioAgentApprovalSupport(fakeMessages(), runs, resolutions, gateway,
                null, null, zeroCostCatalog(), null, null,
                new StudioAgentPayloadMapper(new ObjectMapper()), null, submitted::add, null,
                new StudioAgentActionPolicy(guard));
    }

    private static final class RestrictedProjects implements ProjectRepository {
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }

        public ProjectEntity findOwned(String id, String ownerUserId) { return null; }

        public int insert(ProjectEntity project) { return 1; }

        public int updateOwned(ProjectEntity project) { return 1; }

        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }

        public String findRole(String projectId, String userId) {
            return "prj_1".equals(projectId) && "u_1".equals(userId) ? ROLE_EDITOR : null;
        }

        public ProjectActionPolicy findActionPolicy(String projectId) {
            return new ProjectActionPolicy(false, false);
        }
    }

    @Test
    void batchApprovalTranscriptShowsItemCountInsteadOfNull() {
        List<AgentMessageEntity> recorded = new ArrayList<>();
        AgentMessageRepository recordingMessages = (AgentMessageRepository) Proxy.newProxyInstance(
                StudioAgentApprovalSupportTest.class.getClassLoader(),
                new Class<?>[] { AgentMessageRepository.class },
                (proxy, method, args) -> {
                    if ("insert".equals(method.getName())) {
                        recorded.add((AgentMessageEntity) args[0]);
                        return 1;
                    }
                    return List.of();
                });
        StudioAgentApprovalSupport batchSupport = new StudioAgentApprovalSupport(recordingMessages, runs, resolutions,
                gateway, null, null, zeroCostCatalog(), null, null,
                new StudioAgentPayloadMapper(new ObjectMapper()), null, submitted::add);

        batchSupport.deliverApproval(session(), "w_batch",
                new ApprovalDecisionRequestDTO("reject", "换个模型", null, null, null, null));

        assertEquals(1, recorded.size());
        String contentJson = recorded.get(0).getContentJson();
        assertTrue(contentJson.contains("批量生成请求（2 项）"), contentJson);
        assertTrue(!contentJson.contains("「null」"), "batch approval transcript must never render literal null: " + contentJson);
    }

    @Test
    void repeatedDeliveryReplaysWithoutDuplicatingResolution() {
        parkedApprovalRun();
        var support = support();
        support.deliverApproval(session(), "w_1",
                new ApprovalDecisionRequestDTO("approve", null, null, 2, 0, List.of()));
        Map<String, Object> replay = support.deliverApproval(session(), "w_1",
                new ApprovalDecisionRequestDTO("approve", null, null, 2, 0, List.of()));

        assertEquals(Boolean.TRUE, replay.get("idempotent"), "second POST replays the outcome");
        assertEquals(1, resolutions.rows.size(), "terminal row stays unique per wait");
        assertEquals(1, submitted.size());
    }

    @Test
    void openWaitWithoutParkedRunStillRecordsResolution() {
        // Crash window: the wait is open but the run row never parked.
        support().deliverApproval(session(), "w_1",
                new ApprovalDecisionRequestDTO("approve", null, null, 2, 0, List.of()));

        AgentApprovalResolutionEntity row = resolutions.rows.get("w_1");
        assertNotNull(row);
        assertEquals("approved", row.getVerdict());
        assertNull(row.getRunId(), "no parked run existed to link");
        assertNotNull(row.getResumeRunId());
        assertEquals(1, submitted.size());
    }

    @Test
    void cancelParkedApprovalRunRecordsCancelledVerdict() {
        AgentRunEntity parked = parkedApprovalRun();
        // cancelRun captures the open-wait view before the harness-side cancel.
        Map<String, Object> waitView = new LinkedHashMap<>(approvalWait);
        waitView.put("arguments", new StudioAgentPayloadMapper(new ObjectMapper())
                .readJson(OPS_ARGS));

        support().recordCancellation(parked, "w_1", waitView);

        AgentApprovalResolutionEntity row = resolutions.rows.get("w_1");
        assertNotNull(row);
        assertEquals("cancelled", row.getVerdict());
        assertEquals("run_parked", row.getRunId());
        assertNull(row.getResumeRunId());
        assertEquals("workspace_propose_ops", row.getToolName());
        // 取消路径拿到的是解析后的 arguments Map，落库必须回写成 JSON。
        assertTrue(row.getArgumentsJson().startsWith("{"),
                "parsed arguments map must serialize back to JSON: " + row.getArgumentsJson());
        assertNull(row.getOpsSkipped());
    }

    private AgentRunEntity parkedGenerationRun() {
        AgentRunEntity run = new AgentRunEntity();
        run.setId("run_gen_parked");
        run.setSessionId("ses_1");
        run.setUserId("u_1");
        run.setStatus("waiting_approval");
        run.setTriggerKind("user_message");
        run.setResultJson("{\"waitId\":\"w_gen\"}");
        run.setStartedAt(Instant.now().minusSeconds(60));
        runs.rows.put(run.getId(), run);
        return run;
    }

    private static ModelCatalogRepository costedCatalog() {
        return (ModelCatalogRepository) Proxy.newProxyInstance(
                StudioAgentApprovalSupportTest.class.getClassLoader(),
                new Class<?>[] { ModelCatalogRepository.class },
                (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> Map.of("creditCost", 5);
                    case "enabledRoutePlatformCodes" -> Map.of();
                    default -> null;
                });
    }

    private static GenerationTaskResponseDTO cachedTask() {
        Instant now = Instant.now();
        return new GenerationTaskResponseDTO("generation-task.v1", "gen_old", "ws_1", "shot_x", "video-model",
                "succeeded", 1, "prov-1",
                List.of(new GenerationCandidateResponseDTO("c0", "succeeded", "storage://object/sha-a",
                        null, null, 5000L, "video-model", Map.of())),
                null, now, now, now, 0, "agent", "ses_1:w_1", "user-1");
    }

    /**
     * F1 回归：request_generation 复用命中时任务已终态——终态快照必须随交付下发
     * （工具据此同步 completed，不挂 ASYNC_OPERATION），且不重复冻结积分。
     */
    @Test
    void generationCacheHitDeliversTerminalResultWithoutFreezing() {
        parkedGenerationRun();
        GenerationTaskCaseImpl generationTasks = mock(GenerationTaskCaseImpl.class);
        when(generationTasks.createFromAgentIntentWithReuse(any(), any(), any(), any(), any()))
                .thenReturn(new GenerationCreation(cachedTask(),
                        new StorageService.StoredFile("storage://object/sha-a", "sha-a", 1, null, "video/mp4")));
        CreditCaseImpl credits = mock(CreditCaseImpl.class);
        when(credits.balance("u_1")).thenReturn(1000);
        RecordingTurnRunner turnRunner = new RecordingTurnRunner();
        StudioAgentApprovalSupport support = new StudioAgentApprovalSupport(fakeMessages(), runs, resolutions,
                gateway, generationTasks, credits, costedCatalog(), null, null,
                new StudioAgentPayloadMapper(new ObjectMapper()), turnRunner, Runnable::run);

        Map<String, Object> result = support.deliverApproval(session(), "w_gen",
                new ApprovalDecisionRequestDTO("approve", null, null, null, null, null));

        assertEquals("gen_old", result.get("taskId"));
        verify(credits, never()).freeze(anyString(), anyInt(), anyString(), anyString());
        assertNotNull(turnRunner.grant, "the resume turn must carry the approval grant");
        Map<String, Object> delivery = turnRunner.grant.delivery();
        assertEquals("gen_old", delivery.get("taskId"));
        @SuppressWarnings("unchecked")
        Map<String, Object> taskResult = (Map<String, Object>) delivery.get("taskResult");
        assertNotNull(taskResult, "a cache hit must ship the terminal snapshot for the synchronous tool result");
        assertEquals("succeeded", taskResult.get("status"));
        assertEquals("gen_old", taskResult.get("taskId"));
        assertEquals(1, resolutions.rows.size());
    }

    /**
     * Y7-PR1: a generation approval with items[] creates one batch + N tasks in the
     * same decision, records batch/effective/overrides in the resolution, and a
     * repeated POST replays instead of creating a second batch.
     */
    @Test
    void batchApprovalRecordsAuditAndReplaysWithoutASecondBatch() {
        AgentRunEntity parked = new AgentRunEntity();
        parked.setId("run_batch_parked");
        parked.setSessionId("ses_1");
        parked.setUserId("u_1");
        parked.setStatus("waiting_approval");
        parked.setTriggerKind("user_message");
        parked.setResultJson("{\"waitId\":\"w_batch\"}");
        parked.setStartedAt(Instant.now().minusSeconds(60));
        runs.rows.put(parked.getId(), parked);

        RecordingAccounts accounts = new RecordingAccounts(1000);
        RecordingLedger ledger = new RecordingLedger();
        CreditCaseImpl credits = new CreditCaseImpl(accounts, ledger);
        List<String> enqueued = new ArrayList<>();
        FakeBatches batches = new FakeBatches();
        RecordingTurnRunner turnRunner = new RecordingTurnRunner();
        GenerationTaskCaseImpl generationTasks = realGenerationTasks(credits, ledger, enqueued);
        GeneratorBatchCaseSupport support = new GeneratorBatchCaseSupport(generationTasks, credits, batches,
                turnRunner, ledger, accounts, enqueued);

        Map<String, Object> first = support.deliverApproval(session(), "w_batch",
                new ApprovalDecisionRequestDTO("approve", null, null, null, null, null));
        Map<String, Object> replay = support.deliverApproval(session(), "w_batch",
                new ApprovalDecisionRequestDTO("approve", null, null, null, null, null));

        assertEquals(Boolean.TRUE, replay.get("idempotent"));
        assertNotNull(first.get("batchId"));
        assertEquals(1, batches.byWait.size(), "one approval wait owns exactly one batch");
        assertEquals(2, batches.byWait.get("w_batch").items.size());
        AgentApprovalResolutionEntity row = resolutions.rows.get("w_batch");
        assertNotNull(row);
        assertEquals(first.get("batchId"), row.getBatchId());
        assertNotNull(row.getEffectiveArgumentsJson());
        assertEquals(2, enqueued.size(), "replay does not re-enqueue the batch");
    }

    /** Small adapter so the batch test can reuse the existing fake run/resolution wiring. */
    private final class GeneratorBatchCaseSupport {
        private final StudioAgentApprovalSupport support;

        GeneratorBatchCaseSupport(GenerationTaskCaseImpl generationTasks, CreditCaseImpl credits,
                                  FakeBatches batches, RecordingTurnRunner turnRunner,
                                  RecordingLedger ledger, RecordingAccounts accounts, List<String> enqueued) {
            GenerationBilling billing = new GenerationBilling(credits, ledger, approvalCatalog(), null);
            GenerationBatchPreflight preflight = new GenerationBatchPreflight(
                    new ObjectMapper().findAndRegisterModules(), approvalCatalog(), null, null, null,
                    billing, credits);
            GenerationBatchCase batchCase = new GenerationBatchCase(generationTasks, batches, preflight,
                    taskQueue(enqueued), new ObjectMapper().findAndRegisterModules());
            support = new StudioAgentApprovalSupport(fakeMessages(), runs, resolutions, gateway,
                    generationTasks, credits, approvalCatalog(), null, null,
                    new StudioAgentPayloadMapper(new ObjectMapper()), turnRunner, Runnable::run, batchCase, null);
        }

        Map<String, Object> deliverApproval(AgentSessionEntity session, String waitId,
                                            ApprovalDecisionRequestDTO request) {
            return support.deliverApproval(session, waitId, request);
        }
    }

    private static io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue taskQueue(
            List<String> enqueued) {
        return new io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue() {
            public void enqueue(String taskId) { enqueued.add(taskId); }
            public String take(java.time.Duration timeout) { return null; }
            public boolean claim(String taskId, java.time.Duration ttl) { return true; }
        };
    }

    /**
     * W4c 配额归属：批准生成走集中创建路径——真实 GenerationTaskCaseImpl 在落行/入队前
     * 写恰一条 gen_freeze+taskId；审批层自身不再冻结，账本里该冻结恰出现一次。
     */
    @Test
    void generationApprovalFreezesExactlyOnceViaCreationPath() {
        parkedGenerationRun();
        RecordingAccounts accounts = new RecordingAccounts(100);
        RecordingLedger ledger = new RecordingLedger();
        CreditCaseImpl credits = new CreditCaseImpl(accounts, ledger);
        List<String> enqueued = new ArrayList<>();
        GenerationTaskCaseImpl generationTasks = realGenerationTasks(credits, ledger, enqueued);
        RecordingTurnRunner turnRunner = new RecordingTurnRunner();
        StudioAgentApprovalSupport support = new StudioAgentApprovalSupport(fakeMessages(), runs, resolutions,
                gateway, generationTasks, credits, approvalCatalog(), null, null,
                new StudioAgentPayloadMapper(new ObjectMapper()), turnRunner, Runnable::run);

        Map<String, Object> result = support.deliverApproval(session(), "w_gen",
                new ApprovalDecisionRequestDTO("approve", null, null, null, null, null));

        String taskId = String.valueOf(result.get("taskId"));
        assertEquals(1, enqueued.size());
        assertEquals(taskId, enqueued.get(0));
        assertEquals(1, ledger.countByRef("gen_freeze", taskId),
                "exactly one gen_freeze for the approved task");
        assertEquals(1, accounts.freezeCalls, "the creation path is the only freeze site");
        assertEquals(5, accounts.frozen);
    }

    /** 审批路径专用目录：session 模型免计费（chatCost=0），video-model 列于 enabled 且价 5。 */
    private static ModelCatalogRepository approvalCatalog() {
        Map<String, Object> videoRow = Map.of("id", "video-model", "modality", "video",
                "enabled", true, "creditCost", 5);
        return (ModelCatalogRepository) Proxy.newProxyInstance(
                StudioAgentApprovalSupportTest.class.getClassLoader(),
                new Class<?>[] { ModelCatalogRepository.class },
                (proxy, method, args) -> switch (method.getName()) {
                    case "listEnabled" -> "video".equals(args[0]) ? List.of(videoRow) : List.of();
                    case "findById" -> "video-model".equals(args[0]) ? videoRow : Map.of("creditCost", 0);
                    case "enabledRoutePlatformCodes" -> Map.of();
                    default -> null;
                });
    }

    private static GenerationTaskCaseImpl realGenerationTasks(CreditCaseImpl credits,
                                                              RecordingLedger ledger,
                                                              List<String> enqueued) {
        io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue queue =
                new io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationJobQueue() {
                    public void enqueue(String taskId) { enqueued.add(taskId); }
                    public String take(java.time.Duration timeout) { return null; }
                    public boolean claim(String taskId, java.time.Duration ttl) { return true; }
                };
        io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus bus =
                new io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationEventBus() {
                    public void publish(String taskId, String snapshotJson) { }
                    public AutoCloseable subscribe(String taskId, java.util.function.Consumer<String> listener) {
                        return () -> { };
                    }
                };
        GenerationBilling billing = new GenerationBilling(credits, ledger, approvalCatalog(), null);
        ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
        return new GenerationTaskCaseImpl(new InMemoryGenerationTaskRepository(),
                mapper, allOnFlags(), quietAudit(), approvalCatalog(),
                () -> "u_1", queue, bus, noAssetContent(), billing,
                new GenerationTerminalEffects(null, null, mapper));
    }

    private static io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl allOnFlags() {
        io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository repo =
                new io.github.lnyocly.zhiying.domain.operations.adapter.repository.FeatureFlagRepository() {
                    public Boolean findOverride(String key) { return true; }
                    public io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity findByKey(String key) { return null; }
                    public List<io.github.lnyocly.zhiying.domain.operations.model.entity.FeatureFlagEntity> listAll() { return List.of(); }
                    public void upsert(String key, boolean enabled, String updatedBy, Instant now) { }
                };
        return new io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl(repo, true, true, true, true);
    }

    private static io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl quietAudit() {
        io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository repo =
                new io.github.lnyocly.zhiying.domain.operations.adapter.repository.AuditLogRepository() {
                    public void insert(io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity log) { }
                    public List<io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity> list(
                            String q, String actionPrefix, Instant from, Instant to, int limit, int offset) {
                        return List.of();
                    }
                    public long count(String q, String actionPrefix, Instant from, Instant to) { return 0; }
                };
        return new io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl(repo, new ObjectMapper(),
                new io.micrometer.core.instrument.simple.SimpleMeterRegistry(), () -> null);
    }

    private static io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader noAssetContent() {
        return new io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader() {
            public io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService.StoredContent read(
                    String projectId, String assetId) {
                throw new UnsupportedOperationException();
            }
        };
    }

    private static final class RecordingAccounts
            implements io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository {
        int balance;
        int frozen;
        int freezeCalls;
        RecordingAccounts(int balance) { this.balance = balance; }
        public io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity findById(String userId) {
            io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity account =
                    new io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity();
            account.setUserId(userId);
            account.setBalance(balance);
            account.setFrozen(frozen);
            return account;
        }
        public int upsert(String userId, int value, int held, Instant now) { balance = value; frozen = held; return 1; }
        public int freeze(String userId, int amount, Instant now) {
            freezeCalls++;
            if (balance < amount) return 0;
            balance -= amount;
            frozen += amount;
            return 1;
        }
        public int settle(String userId, int amount, Instant now) { frozen -= amount; return 1; }
        public int refund(String userId, int amount, Instant now) { frozen -= amount; balance += amount; return 1; }
        public int deduct(String userId, int amount, Instant now) { if (balance < amount) return 0; balance -= amount; return 1; }
        public int grant(String userId, int amount, Instant now) { balance += amount; return 1; }
        public List<io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity> listAll() {
            return List.of(findById("u_1"));
        }
    }

    private static final class RecordingLedger
            implements io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository {
        final List<io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity> entries = new ArrayList<>();
        public int insert(io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity entry) {
            entries.add(entry);
            return 1;
        }
        public List<io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity> listByUser(
                String userId, int limit) { return List.of(); }
        public int countByRef(String refType, String refId) {
            return (int) entries.stream()
                    .filter(e -> refType.equals(e.getRefType()) && refId.equals(e.getRefId())).count();
        }
        public io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity findByRef(
                String type, String refType, String refId) {
            return entries.stream()
                    .filter(e -> type.equals(e.getType()) && refType.equals(e.getRefType())
                            && refId.equals(e.getRefId()))
                    .findFirst().orElse(null);
        }
    }

    /** 捕获恢复回合的授权交付：本用例只验证交付内容，不真跑回合。 */
    private static final class RecordingTurnRunner extends StudioAgentTurnRunner {
        AgentTurnContext.ApprovalGrant grant;

        RecordingTurnRunner() {
            super(null, null, null, null, null, null, null, null, null, null, null);
        }

        @Override
        void runApproval(AgentSessionEntity session, AgentRunEntity run, AgentTurnContext.ApprovalGrant grant,
                         Map<String, Object> workspaceSnapshot, int chatCost, List<String> runtimeSkillNames) {
            this.grant = grant;
        }
    }

    private static final class FakeRuns implements AgentRunRepository {
        final Map<String, AgentRunEntity> rows = new LinkedHashMap<>();

        @Override public int insert(AgentRunEntity entity) { rows.put(entity.getId(), entity); return 1; }

        @Override public int finish(AgentRunEntity entity) { return 0; }

        @Override public int cancelIfActive(String id, String userId, Instant finishedAt, String errorMessage) {
            return 0;
        }

        @Override public AgentRunEntity findById(String id) { return rows.get(id); }

        @Override public AgentRunEntity findLatestOpenBySession(String sessionId, String userId) { return null; }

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
            if (row == null || !expectedStatus.equals(row.getStatus())) return 0;
            row.setStatus("succeeded");
            row.setResultJson(resultJson);
            row.setFinishedAt(finishedAt);
            return 1;
        }

        @Override
        public List<AgentRunEntity> findStaleByStatus(String status, Instant before, int limit) {
            return List.of();
        }

        @Override
        public List<AgentRunEntity> findStaleRunnableByTrigger(String triggerKind, Instant before, int limit) {
            return List.of();
        }

        @Override
        public int claimStaleRedrive(String id, String userId, long redriveAtEpochMs, long staleBeforeEpochMs) {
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

    private static final class FakeBatches implements GenerationBatchRepository {
        final Map<String, Batch> byWait = new LinkedHashMap<>();

        public int insertBatch(GenerationBatchEntity batch) {
            if (byWait.containsKey(batch.getApprovalWaitId())) return 0;
            Batch saved = new Batch();
            saved.entity = batch;
            byWait.put(batch.getApprovalWaitId(), saved);
            return 1;
        }

        public GenerationBatchEntity findByApprovalWaitId(String approvalWaitId) {
            Batch batch = byWait.get(approvalWaitId);
            return batch == null ? null : batch.entity;
        }

        public int insertItem(GenerationBatchItemEntity item) {
            byWait.values().stream().filter(b -> b.entity.getBatchId().equals(item.getBatchId()))
                    .findFirst().orElseThrow().items.add(item);
            return 1;
        }

        public List<GenerationBatchItemEntity> listItems(String batchId) {
            return byWait.values().stream().filter(b -> b.entity.getBatchId().equals(batchId))
                    .findFirst().map(b -> List.copyOf(b.items)).orElse(List.of());
        }

        public GenerationBatchEntity findById(String batchId) {
            return byWait.values().stream().map(b -> b.entity)
                    .filter(b -> b.getBatchId().equals(batchId)).findFirst().orElse(null);
        }

        public GenerationBatchEntity lockById(String batchId) {
            return findById(batchId);
        }

        public GenerationBatchEntity findLatestBySession(String sessionId, String ownerUserId) {
            GenerationBatchEntity latest = null;
            for (Batch entry : byWait.values()) {
                if (java.util.Objects.equals(sessionId, entry.entity.getSessionId())
                        && java.util.Objects.equals(ownerUserId, entry.entity.getOwnerUserId())) {
                    latest = entry.entity;
                }
            }
            return latest;
        }

        public GenerationBatchItemEntity findItemByTaskId(String taskId) {
            return null;
        }

        public int closeBatch(String batchId, String status, Instant updatedAt) {
            return 0;
        }

        public int updateItemStatus(String batchId, int itemIndex, String status, String errorJson,
                                    Instant updatedAt) {
            return 0;
        }

        public int updateItemRetry(String batchId, int itemIndex, String taskId, String status,
                                   Instant updatedAt) {
            return 0;
        }

        public int updateItemTask(String batchId, int itemIndex, String taskId, String effectiveRequestJson,
                                  String overridesJson, String status, Instant updatedAt) {
            return 1;
        }

        public List<GenerationBatchEntity> listOpen(int limit) {
            return List.of();
        }

        private static final class Batch {
            GenerationBatchEntity entity;
            final List<GenerationBatchItemEntity> items = new ArrayList<>();
        }
    }

    private static final class FakeResolutions implements AgentApprovalResolutionRepository {
        final Map<String, AgentApprovalResolutionEntity> rows = new LinkedHashMap<>();

        @Override
        public int insertIfAbsent(AgentApprovalResolutionEntity entity) {
            if (rows.containsKey(entity.getWaitId())) return 0;
            rows.put(entity.getWaitId(), entity);
            return 1;
        }

        @Override
        public List<AgentApprovalResolutionEntity> list(String userId, String sessionId,
                                                        String runId, String verdict,
                                                        int offset, int limit) {
            return rows.values().stream()
                    .filter(r -> userId == null || userId.equals(r.getUserId()))
                    .filter(r -> sessionId == null || sessionId.equals(r.getSessionId()))
                    .filter(r -> runId == null || runId.equals(r.getRunId())
                            || runId.equals(r.getResumeRunId()))
                    .filter(r -> verdict == null || verdict.equals(r.getVerdict()))
                    .skip(offset).limit(limit).toList();
        }

        @Override
        public long count(String userId, String sessionId, String runId, String verdict) {
            return list(userId, sessionId, runId, verdict, 0, Integer.MAX_VALUE).size();
        }
    }
}
