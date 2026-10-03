package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationCandidateResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationCreation;
import io.github.lnyocly.zhiying.cases.generation.GenerationTaskCaseImpl;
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

    private final Map<String, Object> approvalWait = Map.of(
            "waitId", "w_1", "executionId", "exe_1", "sessionId", "ses_1",
            "toolName", "workspace_propose_ops", "callId", "call_1",
            "arguments", OPS_ARGS, "createdAtEpochMs", 1_700_000_000_000L);

    private final Map<String, Object> generationWait = Map.of(
            "waitId", "w_gen", "executionId", "exe_2", "sessionId", "ses_1",
            "toolName", "request_generation", "callId", "call_2",
            "arguments", GEN_ARGS, "createdAtEpochMs", 1_700_000_000_000L);

    private final Map<String, Map<String, Object>> waitsById = Map.of("w_1", approvalWait, "w_gen", generationWait);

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
                null, now, now, now);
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

    /** 捕获恢复回合的授权交付：本用例只验证交付内容，不真跑回合。 */
    private static final class RecordingTurnRunner extends StudioAgentTurnRunner {
        AgentTurnContext.ApprovalGrant grant;

        RecordingTurnRunner() {
            super(null, null, null, null, null, null, null, null, null);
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
