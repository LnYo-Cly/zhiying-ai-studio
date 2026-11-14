package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.permission.AgentApprovalRequiredException;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.harness.HarnessActor;
import io.github.lnyocly.ai4j.harness.HarnessCommandGateway;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.ai4j.harness.HarnessPersistence;
import io.github.lnyocly.ai4j.harness.HarnessValidationException;
import io.github.lnyocly.ai4j.platform.openai.tool.Tool;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.model.AgentPermissionMode;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.StudioHarnessRuntime;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.fail;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HostStudioToolExecutorTest {

    private static final String OPS_ARGS =
            "{\"summary\":\"add shot\",\"ops\":[{\"kind\":\"add-node\",\"nodeKind\":\"shot\"}]}";
    private static final String GEN_ARGS =
            "{\"modality\":\"video\",\"modelId\":\"seedance-2.0\",\"prompt\":\"转身镜头\",\"aspectRatio\":\"9:16\"}";
    private static final String BATCH_ARGS = """
            {"items":[
              {"modality":"video","modelId":"seedance-2.0","prompt":"镜头0","spec":{"aspectRatio":"9:16"}},
              {"modality":"video","modelId":"seedance-2.0","prompt":"镜头1","spec":{"aspectRatio":"9:16"}}
            ]}
            """;

    @AfterEach
    void cleanup() {
        AgentTurnContext.clear();
        StudioHarnessRuntime.clear();
    }

    @Test
    void workspaceProposeOpsSuspendsForApproval() {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of()));
        AgentApprovalRequiredException ex = assertThrows(AgentApprovalRequiredException.class,
                () -> executor.execute(AgentToolCall.builder()
                        .name("workspace_propose_ops").arguments(OPS_ARGS).build()));
        assertEquals("workspace_propose_ops", ex.getRequest().getToolName());
        assertEquals(OPS_ARGS, ex.getRequest().getArguments());
    }

    @Test
    void approvedGrantWithMatchingArgsReturnsApplied() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("summary", "add shot",
                "ops", List.of(Map.of("kind", "add-node", "nodeKind", "shot")));
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("workspace_propose_ops", args, true, Map.of())));
        String out = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(OPS_ARGS).build());
        assertTrue(out.contains("approved_applied"));
    }

    /**
     * The host-apply receipt rides the grant delivery and must land verbatim on the
     * resumed TOOL span output — admin observability parses opsSkipped/skippedKinds
     * out of this JSON.
     */
    @Test
    void approvedGrantEchoesHostApplyReceipt() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("summary", "add shot",
                "ops", List.of(Map.of("kind", "add-node", "nodeKind", "shot")));
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("workspace_propose_ops", args, true,
                        Map.of("opsApplied", 1, "opsSkipped", 1,
                                "skippedKinds", List.of("timeline.removeClips")))));
        String out = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(OPS_ARGS).build());
        var json = new ObjectMapper().readTree(out);
        assertEquals("approved_applied", json.path("status").asText());
        assertEquals(1, json.path("opsApplied").asInt());
        assertEquals(1, json.path("opsSkipped").asInt());
        assertEquals("timeline.removeClips", json.path("skippedKinds").get(0).asText());
    }

    @Test
    void deniedGrantWithMatchingArgsReturnsDenied() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("summary", "add shot",
                "ops", List.of(Map.of("kind", "add-node", "nodeKind", "shot")));
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("workspace_propose_ops", args, false,
                        Map.of("note", "这段先别落画布，改完剧本再来"))));
        String out = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(OPS_ARGS).build());
        var json = new ObjectMapper().readTree(out);
        assertEquals("denied", json.path("status").asText());
        assertEquals("user_denied", json.path("denial").path("reason").asText());
        assertEquals("这段先别落画布，改完剧本再来", json.path("denial").path("note").asText());
        assertFalse(json.path("denial").path("retryable").asBoolean());
        assertTrue(json.path("message").asText().contains("这段先别落画布，改完剧本再来"), out);
    }

    @Test
    void grantForDifferentArgsSuspendsAgain() {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("workspace_propose_ops",
                        Map.of("summary", "other", "ops", List.of()), true, Map.of())));
        assertThrows(AgentApprovalRequiredException.class,
                () -> executor.execute(AgentToolCall.builder()
                        .name("workspace_propose_ops").arguments(OPS_ARGS).build()));
    }

    @Test
    void requestGenerationSuspendsForApproval() {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of()));
        AgentApprovalRequiredException ex = assertThrows(AgentApprovalRequiredException.class,
                () -> executor.execute(AgentToolCall.builder()
                        .name("request_generation").arguments(GEN_ARGS).build()));
        assertEquals("request_generation", ex.getRequest().getToolName());
    }

    @Test
    void approvedGenerationReturnsSubmittedTask() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("modality", "video", "modelId", "seedance-2.0",
                "prompt", "转身镜头", "aspectRatio", "9:16");
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", args, true,
                        Map.of("taskId", "gen_42"))));
        String out = executor.execute(AgentToolCall.builder()
                .name("request_generation").arguments(GEN_ARGS).build());
        assertTrue(out.contains("submitted"));
        assertTrue(out.contains("gen_42"));
    }

    /**
     * H4: an approved request_generation returns a durable pending execution whose
     * operationId is the generation taskId — the harness parks the turn on
     * Wait(ASYNC_OPERATION) and the poller delivers the terminal result.
     */
    @Test
    void approvedGenerationStartReturnsPendingWithTaskId() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("modality", "video", "modelId", "seedance-2.0",
                "prompt", "转身镜头", "aspectRatio", "9:16");
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", args, true,
                        Map.of("taskId", "gen_42"))));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_9").arguments(GEN_ARGS).build());
        assertTrue(execution.isPending());
        assertEquals("gen_42", execution.getInitialResult().getOperationId());
        assertNull(execution.getCompletion(),
                "a durable pending carries no JVM-local completion — the poller delivers");
        assertTrue(execution.getInitialResult().getOutput().contains("submitted"));
    }

    /**
     * W4b 复用命中：审批交付里带已终态快照时，工具同步返回 completed，绝不挂
     * ASYNC_OPERATION wait（没有 worker 会来唤醒一个已终态任务）。
     */
    @Test
    void approvedGenerationCacheHitCompletesWithTerminalResult() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("modality", "video", "modelId", "seedance-2.0",
                "prompt", "转身镜头", "aspectRatio", "9:16");
        Map<String, Object> cached = Map.of(
                "ok", true, "status", "succeeded", "taskId", "gen_42",
                "candidates", List.of(Map.of("candidateId", "c0", "videoUrl", "storage://object/sha-a")));
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", args, true,
                        Map.of("taskId", "gen_42", "taskResult", cached))));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_9").arguments(GEN_ARGS).build());

        assertTrue(!execution.isPending(), "a cache hit must not park an ASYNC_OPERATION wait");
        String out = execution.getInitialResult().getOutput();
        assertTrue(out.contains("\"status\":\"succeeded\""), out);
        assertTrue(out.contains("gen_42"), out);
        assertTrue(out.contains("sha-a"), out);
    }

    /**
     * Y7-PR2: an approved multi-item batch parks ONE ASYNC_OPERATION wait keyed by
     * batchId; the per-item tasks never wake the agent individually.
     */
    @Test
    void approvedBatchStartReturnsPendingWithBatchId() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> delivery = new java.util.LinkedHashMap<>();
        delivery.put("batchId", "batch_7");
        delivery.put("taskIds", List.of("gen_a", "gen_b"));
        delivery.put("approvedIndexes", List.of(0, 1));
        delivery.put("items", List.of(
                Map.of("index", 0, "taskId", "gen_a", "status", "queued"),
                Map.of("index", 1, "taskId", "gen_b", "status", "queued")));
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", Map.of(), true, delivery,
                        "call_b", null)));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_b").arguments(BATCH_ARGS).build());

        assertTrue(execution.isPending(), "a live batch must park on its batchId");
        assertEquals("batch_7", execution.getInitialResult().getOperationId());
        String out = execution.getInitialResult().getOutput();
        assertTrue(out.contains("\"status\":\"submitted\""), out);
        assertTrue(out.contains("batch_7"), out);
        assertFalse(out.contains("\"taskId\":\"batch_7\""), "batchId must not ride the taskId field");
    }

    /** All items already terminal (reuse hits): return the summary synchronously, never park. */
    @Test
    void approvedBatchThatIsAlreadyTerminalCompletesWithTheSummary() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> summary = Map.of(
                "ok", true, "status", "succeeded", "batchId", "batch_7",
                "summary", Map.of("requested", 2, "approved", 2, "succeeded", 2,
                        "failed", 0, "cancelled", 0),
                "items", List.of(
                        Map.of("index", 0, "taskId", "gen_a", "status", "succeeded", "reused", true),
                        Map.of("index", 1, "taskId", "gen_b", "status", "succeeded", "reused", true)));
        Map<String, Object> delivery = new java.util.LinkedHashMap<>();
        delivery.put("batchId", "batch_7");
        delivery.put("batchSummary", summary);
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", Map.of(), true, delivery,
                        "call_b", null)));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_b").arguments(BATCH_ARGS).build());

        assertFalse(execution.isPending(), "no worker will wake an already-terminal batch");
        var json = new ObjectMapper().readTree(execution.getInitialResult().getOutput());
        assertEquals("succeeded", json.path("status").asText());
        assertEquals(2, json.path("items").size());
    }

    /** Approved grant without a recorded taskId fails the call instead of parking. */
    @Test
    void approvedGenerationWithoutTaskIdFailsClosed() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("modality", "video", "modelId", "seedance-2.0",
                "prompt", "转身镜头", "aspectRatio", "9:16");
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", args, true, Map.of())));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_9").arguments(GEN_ARGS).build());
        assertTrue(!execution.isPending());
        assertTrue(execution.getInitialResult().getOutput().contains("no generation task"));
    }

    /** A denied generation grant completes with a do-not-retry marker, never pending. */
    @Test
    void deniedGenerationStartCompletesDenied() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("modality", "video", "modelId", "seedance-2.0",
                "prompt", "转身镜头", "aspectRatio", "9:16");
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", args, false,
                        Map.of("note", "太贵了，换便宜模型"))));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_9").arguments(GEN_ARGS).build());
        assertFalse(execution.isPending());
        var json = new ObjectMapper().readTree(execution.getInitialResult().getOutput());
        assertEquals("denied", json.path("status").asText());
        assertEquals("user_denied", json.path("denial").path("reason").asText());
        assertEquals("太贵了，换便宜模型", json.path("denial").path("note").asText());
        assertFalse(json.path("denial").path("retryable").asBoolean());
    }

    /**
     * G11: the user changed the model, so the grant's effective args differ from the
     * model's original call. Matching by callId must still execute exactly once and
     * never park a second approval card.
     */
    @Test
    void changedModelGrantMatchesByCallIdAndDoesNotParkAgain() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> original = Map.of("modality", "video", "modelId", "seedance-2.0",
                "prompt", "转身镜头", "aspectRatio", "9:16");
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", original, true,
                        Map.of("taskId", "gen_42"), "call_9", "{\"items\":[{\"modelId\":\"video-b\"}]}")));
        String out = executor.execute(AgentToolCall.builder()
                .name("request_generation").callId("call_9").arguments(GEN_ARGS).build());
        assertTrue(out.contains("submitted"));
        assertTrue(out.contains("gen_42"));
    }

    @Test
    void differentCallIdDoesNotReuseTheGrant() {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> original = Map.of("modality", "video", "modelId", "seedance-2.0",
                "prompt", "转身镜头", "aspectRatio", "9:16");
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", original, true,
                        Map.of("taskId", "gen_42"), "call_9", null)));
        assertThrows(AgentApprovalRequiredException.class,
                () -> executor.execute(AgentToolCall.builder()
                        .name("request_generation").callId("call_other").arguments(GEN_ARGS).build()));
    }

    /** Read-only sessions block generation before it reaches the user: policy_denied, not user_denied. */
    @Test
    void readOnlyGenerationIsPolicyDenied() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(), null,
                AgentPermissionMode.READ_ONLY));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_ro").arguments(GEN_ARGS).build());
        assertFalse(execution.isPending());
        var json = new ObjectMapper().readTree(execution.getInitialResult().getOutput());
        assertEquals("blocked", json.path("status").asText());
        assertEquals("policy_denied", json.path("denial").path("reason").asText());
        assertFalse(json.path("denial").path("retryable").asBoolean());
        assertTrue(json.path("denial").path("note").isMissingNode(), json.toString());
    }

    /** start() on a non-async tool stays synchronous (completed result). */
    @Test
    void syncToolStartCompletesInline() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of()));
        var execution = executor.start(AgentToolCall.builder()
                .name("list_models").arguments("{\"modality\":\"video\"}").build());
        assertTrue(!execution.isPending());
        assertTrue(execution.getInitialResult().getOutput().contains("agnes-video-2.5-flash"));
    }

    @Test
    void readOnlyStillReadsButRefusesCanvasOps() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of("nodeCount", 2),
                null, AgentPermissionMode.READ_ONLY));
        String summary = executor.execute(AgentToolCall.builder()
                .name("canvas_get_state").arguments("{}").build());
        assertTrue(summary.contains("\"nodeCount\":2"));
        String ops = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(OPS_ARGS).build());
        var json = new ObjectMapper().readTree(ops);
        assertFalse(json.path("ok").asBoolean());
        assertEquals("blocked", json.path("status").asText());
        assertEquals("policy_denied", json.path("denial").path("reason").asText());
    }

    @Test
    void readOnlyRefusesGenerationWithoutApprovalWait() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                null, AgentPermissionMode.READ_ONLY));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_ro").arguments(GEN_ARGS).build());
        assertFalse(execution.isPending());
        var json = new ObjectMapper().readTree(execution.getInitialResult().getOutput());
        assertFalse(json.path("ok").asBoolean());
        assertEquals("blocked", json.path("status").asText());
    }

    @Test
    void listModelsFiltersVideo() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        String out = executor.execute(AgentToolCall.builder()
                .name("list_models")
                .arguments("{\"modality\":\"video\"}")
                .build());
        assertTrue(out.contains("agnes-video-2.5-flash"));
        assertTrue(!out.contains("agnes-2.5-flash\",") || out.contains("models"));
    }

    // ---------- H5: whitelisted harness_* governance tools ----------

    private static HarnessExecutionContext harnessContext(HarnessCommandGateway gateway) {
        // The slice's task must already exist in the store: facts/decisions bind
        // to context.taskId and requireTaskInScope enforces that.
        gateway.createTask(io.github.lnyocly.ai4j.harness.HarnessTaskSpec.builder()
                .taskId("studio:ses_1").scopeKey("ses_1").title("t").build());
        return new HarnessExecutionContext(gateway, "exe_1", "studio:ses_1",
                "ses_1", "ses_1", "run_1", HarnessActor.agent("test-agent"), null);
    }

    /** The advertised spec list carries exactly the whitelisted governance tools. */
    @Test
    void managementToolSpecsAdvertiseWhitelistOnly() {
        Set<String> names = new HashSet<>();
        for (Object spec : HostStudioToolExecutor.allToolSpecs()) {
            if (spec instanceof Tool tool && tool.getFunction() != null) {
                names.add(tool.getFunction().getName());
            }
        }
        assertTrue(names.containsAll(Set.of(
                "harness_context_get", "harness_fact_record", "harness_decision_propose",
                "harness_evidence_record", "harness_relation_manage")),
                "whitelisted governance tools must be advertised: " + names);
        for (String closed : List.of("harness_task_manage", "harness_control_request",
                "harness_submission_request")) {
            assertTrue(!names.contains(closed),
                    "self-governance tool must not be advertised: " + closed);
        }
    }

    /** The ops vocabulary advertised to the model must include the worldbook reflow op. */
    @Test
    void proposeOpsSpecAdvertisesWorldbookUpsert() {
        for (Object spec : HostStudioToolExecutor.allToolSpecs()) {
            if (spec instanceof Tool tool && tool.getFunction() != null
                    && "workspace_propose_ops".equals(tool.getFunction().getName())) {
                String opsDescription = tool.getFunction().getParameters()
                        .getProperties().get("ops").getDescription();
                assertTrue(opsDescription.contains("upsert-worldbook-entry"),
                        "worldbook reflow op must be advertised to the model: " + opsDescription);
                return;
            }
        }
        fail("workspace_propose_ops spec missing from advertised tools");
    }

    /** fact_record writes a durable fact into the execution's scope; context_get reads it back. */
    @Test
    void factRecordPersistsAndContextGetReadsBack(@TempDir Path dir) throws Exception {
        HarnessCommandGateway gateway = new HarnessCommandGateway(
                HarnessPersistence.file(dir).getStore(), null, HarnessActor.agent("test-agent"));
        StudioHarnessRuntime.set(harnessContext(gateway));
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());

        String recorded = executor.execute(AgentToolCall.builder()
                .name("harness_fact_record")
                .arguments("{\"operation\":\"record\",\"statement\":\"主角林晚是冷峻黑发设定\","
                        + "\"source\":\"user\",\"confidence\":\"high\"}")
                .build());
        assertTrue(recorded.contains("冷峻黑发"), "fact record must echo the persisted statement");

        String context = executor.execute(AgentToolCall.builder()
                .name("harness_context_get").arguments("{}").build());
        assertTrue(context.contains("冷峻黑发"),
                "context_get must surface the fact recorded earlier in the same scope");
    }

    /** decision_propose lands a PROPOSED record; an agent actor can never resolve it. */
    @Test
    void decisionProposeLandsProposedAndResolveIsRejected(@TempDir Path dir) throws Exception {
        HarnessCommandGateway gateway = new HarnessCommandGateway(
                HarnessPersistence.file(dir).getStore(), null, HarnessActor.agent("test-agent"));
        StudioHarnessRuntime.set(harnessContext(gateway));
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());

        String proposed = executor.execute(AgentToolCall.builder()
                .name("harness_decision_propose")
                .arguments("{\"operation\":\"propose\",\"question\":\"视觉风格\","
                        + "\"chosenOption\":\"赛博朋克\",\"rationale\":\"用户提到霓虹雨夜\"}")
                .build());
        assertTrue(proposed.contains("PROPOSED"));
        String decisionId = new ObjectMapper().readTree(proposed).path("decisionId").asText();

        HarnessValidationException ex = assertThrows(HarnessValidationException.class,
                () -> executor.execute(AgentToolCall.builder()
                        .name("harness_decision_propose")
                        .arguments("{\"operation\":\"resolve\",\"decisionId\":\"" + decisionId
                                + "\",\"status\":\"ACCEPTED\"}")
                        .build()));
        assertTrue(ex.getMessage().contains("cannot resolve"),
                "an agent must propose but never resolve a decision");
    }

    /** Closed self-governance names are rejected even when a harness context exists. */
    @Test
    void closedManagementToolsRejectedAtExecution(@TempDir Path dir) {
        HarnessCommandGateway gateway = new HarnessCommandGateway(
                HarnessPersistence.file(dir).getStore(), null, HarnessActor.agent("test-agent"));
        StudioHarnessRuntime.set(harnessContext(gateway));
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        for (String closed : List.of("harness_task_manage", "harness_control_request",
                "harness_submission_request")) {
            IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                    () -> executor.execute(AgentToolCall.builder()
                            .name(closed).arguments("{\"operation\":\"list\"}").build()));
            assertTrue(ex.getMessage().contains("not enabled"), closed + " must be rejected");
        }
    }

    /** Management tools without a harness-governed execution fail explicitly. */
    @Test
    void managementToolWithoutHarnessContextFails() {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        assertThrows(IllegalStateException.class,
                () -> executor.execute(AgentToolCall.builder()
                        .name("harness_fact_record")
                        .arguments("{\"operation\":\"record\",\"statement\":\"x\"}").build()));
    }

    /** A model-supplied foreign scopeKey is refused; facts stay inside the session scope. */
    @Test
    void foreignScopeWriteRejected(@TempDir Path dir) {
        HarnessCommandGateway gateway = new HarnessCommandGateway(
                HarnessPersistence.file(dir).getStore(), null, HarnessActor.agent("test-agent"));
        StudioHarnessRuntime.set(harnessContext(gateway));
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        assertThrows(Exception.class, () -> executor.execute(AgentToolCall.builder()
                .name("harness_fact_record")
                .arguments("{\"operation\":\"record\",\"statement\":\"x\",\"scopeKey\":\"ses_other\"}")
                .build()));
    }
}
