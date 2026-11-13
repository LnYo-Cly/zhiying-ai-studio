package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.agent.AgentRequest;
import io.github.lnyocly.ai4j.agent.session.AgentSessionMetadata;
import io.github.lnyocly.ai4j.agent.session.AgentSessionSnapshot;
import io.github.lnyocly.ai4j.agent.session.AgentSessionStore;
import io.github.lnyocly.ai4j.agent.session.InMemoryAgentSessionStore;
import io.github.lnyocly.ai4j.harness.HarnessAdapterDelivery;
import io.github.lnyocly.ai4j.harness.HarnessAdapterState;
import io.github.lnyocly.ai4j.harness.HarnessActor;
import io.github.lnyocly.ai4j.harness.HarnessCommandGateway;
import io.github.lnyocly.ai4j.harness.HarnessExecutionAdapterSession;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.ai4j.harness.HarnessExecutionSpec;
import io.github.lnyocly.ai4j.harness.HarnessPersistence;
import io.github.lnyocly.ai4j.harness.HarnessRunResult;
import io.github.lnyocly.ai4j.harness.HarnessRunStatus;
import io.github.lnyocly.ai4j.harness.HarnessTaskSpec;
import io.github.lnyocly.ai4j.harness.WaitRecord;
import io.github.lnyocly.ai4j.harness.WaitType;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.ModelProtocol;
import io.github.lnyocly.zhiying.infrastructure.agent.llm.StudioLlmProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * H1 harness wiring: result mapping back to the AgentRuntimePort contract,
 * delivery semantics, durable snapshot payload, live-slice gating and
 * open-wait discovery over a real file-backed harness store.
 */
class StudioHarnessGatewayTest {

    private static final HarnessActor ACTOR = HarnessActor.agent("test");

    private static AgentRuntimePort.ChatRequest chatRequest() {
        return new AgentRuntimePort.ChatRequest(
                "ai4j_ses_1", "user_1", "ws_1", "ses_1", "run_1",
                "provider_a", "model_a", "openai_chat_completions",
                "hello", Map.of(), List.of("skill_a"));
    }

    private static StudioReactAgentGateway gateway() {
        return new StudioReactAgentGateway(null, new StudioLlmProperties(), null, new ObjectMapper());
    }

    private HarnessCommandGateway fileGateway(Path dir) {
        return new HarnessCommandGateway(HarnessPersistence.file(dir).getStore(), null, ACTOR);
    }

    @Test
    void mapResultCompletedReturnsAdapterResult() {
        AgentRuntimePort.AgentResult expected = new AgentRuntimePort.AgentResult("done", 2, 10L, 20L);
        HarnessRunResult result = HarnessRunResult.builder()
                .status(HarnessRunStatus.COMPLETED)
                .adapterResult(expected)
                .outputText("done")
                .build();
        assertSame(expected, StudioHarnessSliceSupport.mapResult(result, null));
    }

    @Test
    void mapResultFailedSurfacesError() {
        HarnessRunResult result = HarnessRunResult.builder()
                .status(HarnessRunStatus.FAILED)
                .error("model exploded")
                .build();
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> StudioHarnessSliceSupport.mapResult(result, null));
        assertTrue(ex.getMessage().contains("model exploded"));
    }

    @Test
    void mapResultWaitingRebuildsAskException(@TempDir Path dir) {
        HarnessCommandGateway gw = fileGateway(dir);
        gw.createTask(HarnessTaskSpec.builder().taskId("studio:ses_1").scopeKey("ses_1").title("t").build());
        var execution = gw.createExecution(HarnessExecutionSpec.builder()
                .taskId("studio:ses_1").scopeKey("ses_1").sessionId("ses_1").build());
        Map<String, Object> envelope = Map.of(
                "type", "ai4j.ask_user.request",
                "callId", "call_1",
                "question", "用哪个模型？",
                "reason", "缺参数",
                "choices", List.of("seedance-2.0", "veo-3.1"),
                "defaultChoice", "seedance-2.0",
                "argumentsRaw", "{\"questions\":[]}",
                "questions", List.of(Map.of("question", "用哪个模型？")));
        WaitRecord wait = gw.ensureWait(execution.getExecutionId(), "studio:ses_1", null,
                WaitType.USER_INPUT, null, null, Map.of("request", envelope), ACTOR);

        HarnessRunResult result = HarnessRunResult.builder()
                .status(HarnessRunStatus.WAITING).waitId(wait.getWaitId()).build();
        AgentRuntimePort.AgentUserInputRequiredException ask = assertThrows(
                AgentRuntimePort.AgentUserInputRequiredException.class,
                () -> StudioHarnessSliceSupport.mapResult(result, gw));
        assertEquals("call_1", ask.getCallId());
        assertEquals("用哪个模型？", ask.getQuestion());
        assertEquals(List.of("seedance-2.0", "veo-3.1"), ask.getChoices());
        assertEquals("seedance-2.0", ask.getDefaultChoice());
        assertEquals("{\"questions\":[]}", ask.getArgumentsRaw());
        assertEquals("ai4j.ask_user.request", ask.getRequestEnvelope().get("type"));
    }

    @Test
    void askExceptionRejectsMissingEnvelope() {
        WaitRecord wait = WaitRecord.builder().waitId("w_1").payload(Map.of()).build();
        assertThrows(IllegalStateException.class,
                () -> StudioHarnessSliceSupport.askException(wait));
    }

    @Test
    void applyDeliveryPassesInputThroughAsNextSliceInput() {
        StudioReactAgentGateway gw = gateway();
        HarnessAdapterState state = HarnessAdapterState.builder()
                .adapterType(StudioHarnessSliceSupport.ADAPTER_TYPE)
                .sessionId("ai4j_ses_1").payload(Map.of("k", "v")).build();
        HarnessAdapterDelivery delivery = gw.applyDelivery(state,
                WaitRecord.builder().waitId("w_1").type(WaitType.USER_INPUT).build(), "answer");
        assertSame(state, delivery.getState());
        assertFalse(delivery.isReplacedPendingResult(),
                "USER_INPUT delivery must become the next slice input, not a tool-result patch");
    }

    @Test
    void openWithoutLiveSliceFailsFast(@TempDir Path dir) {
        StudioReactAgentGateway gw = gateway();
        HarnessCommandGateway command = fileGateway(dir);
        HarnessExecutionContext context = new HarnessExecutionContext(
                command, "exe_1", "studio:ses_1", "ses_1", "ses_1", "run_1", ACTOR, null);
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> gw.open(context, null, null));
        assertTrue(ex.getMessage().contains("ses_1"));
    }

    // ---------- H2: durable recovery without a live slice ----------

    private static StudioReactAgentGateway recoveringGateway(AgentSessionStore store) {
        StudioLlmProperties props = new StudioLlmProperties();
        props.getOpenai().setApiKey("sk-test");
        props.getOpenai().setBaseUrl("http://localhost:9/v1/");
        StudioReactAgentGateway gw = new StudioReactAgentGateway(
                null, props, null, new ObjectMapper());
        gw.sessionStore(store);
        return gw;
    }

    private static AgentSessionStore storeWithSession(String ai4jSessionId, String ownerUserId) {
        InMemoryAgentSessionStore store = new InMemoryAgentSessionStore();
        Map<String, Object> attrs = new java.util.HashMap<>();
        attrs.put("userId", ownerUserId);
        store.save(new AgentSessionSnapshot(
                new AgentSessionMetadata(ai4jSessionId, 1L, 1L, attrs), null, null));
        return store;
    }

    private static HarnessAdapterState durableState() {
        Map<String, Object> payload = new java.util.LinkedHashMap<>();
        payload.put("ai4jSessionId", "ai4j_ses_1");
        payload.put("userId", "user_1");
        payload.put("workspaceId", "ws_1");
        payload.put("sessionId", "ses_1");
        payload.put("providerId", "openai");
        payload.put("modelId", "model_a");
        payload.put("protocol", "openai_chat_completions");
        payload.put("selectedSkillNames", List.of("skill_a"));
        return HarnessAdapterState.builder()
                .adapterType(StudioHarnessSliceSupport.ADAPTER_TYPE)
                .sessionId("ai4j_ses_1")
                .payload(payload)
                .build();
    }

    private static HarnessExecutionContext context(HarnessCommandGateway command) {
        return new HarnessExecutionContext(
                command, "exe_1", "studio:ses_1", "ses_1", "ses_1", "run_1", ACTOR, null);
    }

    @Test
    void openRecoversSliceFromDurableState(@TempDir Path dir) {
        StudioReactAgentGateway gw = recoveringGateway(storeWithSession("ai4j_ses_1", "user_1"));
        HarnessExecutionAdapterSession session = gw.open(
                context(fileGateway(dir)), null, durableState());
        assertNotNull(session, "a valid durable snapshot must rebuild the slice after restart");
        HarnessAdapterState roundTrip = session.snapshot();
        assertEquals("ai4j_ses_1", roundTrip.getSessionId());
        assertEquals("user_1", roundTrip.getPayload().get("userId"));
        assertEquals("openai", roundTrip.getPayload().get("providerId"));
        assertEquals(List.of("skill_a"), roundTrip.getPayload().get("selectedSkillNames"),
                "recovered slice keeps the durable skill selection");
    }

    @Test
    void openRecoveryRejectsForeignAdapterState(@TempDir Path dir) {
        StudioReactAgentGateway gw = recoveringGateway(storeWithSession("ai4j_ses_1", "user_1"));
        HarnessAdapterState foreign = durableState().toBuilder()
                .adapterType("other-adapter").build();
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> gw.open(context(fileGateway(dir)), null, foreign));
        assertTrue(ex.getMessage().contains("ses_1"));
    }

    @Test
    void openRecoveryRejectsCorruptPayload(@TempDir Path dir) {
        StudioReactAgentGateway gw = recoveringGateway(storeWithSession("ai4j_ses_1", "user_1"));
        Map<String, Object> payload = new java.util.LinkedHashMap<>(durableState().getPayload());
        payload.remove("userId");
        HarnessAdapterState corrupt = durableState().toBuilder().payload(payload).build();
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> gw.open(context(fileGateway(dir)), null, corrupt));
        assertTrue(ex.getMessage().contains("corrupt"));
    }

    @Test
    void openRecoveryRejectsForeignSessionScope(@TempDir Path dir) {
        StudioReactAgentGateway gw = recoveringGateway(storeWithSession("ai4j_ses_1", "user_1"));
        Map<String, Object> payload = new java.util.LinkedHashMap<>(durableState().getPayload());
        payload.put("sessionId", "ses_other");
        HarnessAdapterState grafted = durableState().toBuilder().payload(payload).build();
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> gw.open(context(fileGateway(dir)), null, grafted));
        assertTrue(ex.getMessage().contains("different session"));
    }

    @Test
    void openRecoveryFailsWhenAi4jSessionMissing(@TempDir Path dir) {
        StudioReactAgentGateway gw = recoveringGateway(new InMemoryAgentSessionStore());
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> gw.open(context(fileGateway(dir)), null, durableState()));
        assertTrue(ex.getMessage().contains("ai4j session missing"));
    }

    @Test
    void openRecoveryRejectsOwnerMismatch(@TempDir Path dir) {
        StudioReactAgentGateway gw = recoveringGateway(storeWithSession("ai4j_ses_1", "user_other"));
        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> gw.open(context(fileGateway(dir)), null, durableState()));
        assertTrue(ex.getMessage().contains("owner mismatch"));
    }

    @Test
    void snapshotExportsRecoveryPayload() {
        StudioHarnessSliceSupport.LiveSlice slice = new StudioHarnessSliceSupport.LiveSlice(
                chatRequest(), null, ModelProtocol.OPENAI_CHAT_COMPLETIONS, null, null);
        HarnessAdapterState state = new StudioHarnessSliceSupport.SliceSession(
                slice, null, null, null).snapshot();
        assertEquals(StudioHarnessSliceSupport.ADAPTER_TYPE, state.getAdapterType());
        assertEquals("ai4j_ses_1", state.getSessionId());
        assertEquals("user_1", state.getPayload().get("userId"));
        assertEquals("ws_1", state.getPayload().get("workspaceId"));
        assertEquals("ses_1", state.getPayload().get("sessionId"));
        assertEquals("provider_a", state.getPayload().get("providerId"));
        assertEquals("model_a", state.getPayload().get("modelId"));
        assertEquals("openai_chat_completions", state.getPayload().get("protocol"));
        assertEquals(List.of("skill_a"), state.getPayload().get("selectedSkillNames"));
    }

    @Test
    void findOpenResumableWaitScopesAndFilters(@TempDir Path dir) {
        HarnessCommandGateway gw = fileGateway(dir);
        gw.createTask(HarnessTaskSpec.builder().taskId("studio:ses_1").scopeKey("ses_1").title("t").build());
        var execution = gw.createExecution(HarnessExecutionSpec.builder()
                .taskId("studio:ses_1").scopeKey("ses_1").sessionId("ses_1").build());
        assertNull(StudioHarnessSliceSupport.findOpenResumableWait(gw, "ses_1"));

        WaitRecord userWait = gw.ensureWait(execution.getExecutionId(), "studio:ses_1", null,
                WaitType.USER_INPUT, null, null, Map.of("request", Map.of("callId", "c1")), ACTOR);
        gw.ensureWait(execution.getExecutionId(), "studio:ses_1", null,
                WaitType.EXTERNAL_EVENT, "op_1", null, Map.of(), ACTOR);

        WaitRecord found = StudioHarnessSliceSupport.findOpenResumableWait(gw, "ses_1");
        assertNotNull(found);
        assertEquals(userWait.getWaitId(), found.getWaitId());

        // Once the USER_INPUT wait resolves, an APPROVAL wait is the next resumable.
        gw.deliverWait(userWait.getWaitId(), "answer", ACTOR);
        WaitRecord approvalWait = gw.requestApproval(execution.getExecutionId(), "studio:ses_1",
                "workspace_propose_ops", "call_1", "{\"summary\":\"s\"}", ACTOR);
        found = StudioHarnessSliceSupport.findOpenResumableWait(gw, "ses_1");
        assertNotNull(found);
        assertEquals(approvalWait.getWaitId(), found.getWaitId());
        assertNull(StudioHarnessSliceSupport.findOpenResumableWait(gw, "other-session"),
                "waits must be scoped to their own session");

        // Approval listing surfaces only APPROVAL waits, with the card payload intact.
        var pending = StudioHarnessSliceSupport.listPendingApprovals(gw, "ses_1");
        assertEquals(1, pending.size());
        assertEquals(approvalWait.getWaitId(), pending.get(0).get("waitId"));
        assertEquals("workspace_propose_ops", pending.get(0).get("toolName"));
        assertEquals("call_1", pending.get(0).get("callId"));
        assertEquals("{\"summary\":\"s\"}", pending.get(0).get("arguments"));
        assertNotNull(StudioHarnessSliceSupport.findPendingApproval(gw, "ses_1", approvalWait.getWaitId()));
        assertNull(StudioHarnessSliceSupport.findPendingApproval(gw, "ses_1", userWait.getWaitId()),
                "a USER_INPUT wait must not surface through the approvals view");
        assertNull(StudioHarnessSliceSupport.findPendingApproval(gw, "other-session", approvalWait.getWaitId()));
    }

    // ---------- H4: durable ASYNC_OPERATION waits ----------

    @Test
    void mapResultWaitingAsyncRebuildsAsyncException(@TempDir Path dir) {
        HarnessCommandGateway gw = fileGateway(dir);
        gw.createTask(HarnessTaskSpec.builder().taskId("studio:ses_1").scopeKey("ses_1").title("t").build());
        var execution = gw.createExecution(HarnessExecutionSpec.builder()
                .taskId("studio:ses_1").scopeKey("ses_1").sessionId("ses_1").build());
        WaitRecord wait = gw.ensureWait(execution.getExecutionId(), "studio:ses_1", null,
                WaitType.ASYNC_OPERATION, "gen_42", null, Map.of(), ACTOR);

        HarnessRunResult result = HarnessRunResult.builder()
                .status(HarnessRunStatus.WAITING).waitId(wait.getWaitId()).build();
        AgentRuntimePort.AgentAsyncOperationException async = assertThrows(
                AgentRuntimePort.AgentAsyncOperationException.class,
                () -> StudioHarnessSliceSupport.mapResult(result, gw));
        assertEquals(wait.getWaitId(), async.getWaitId());
        assertEquals("gen_42", async.getOperationId());
    }

    @Test
    void findAsyncWaitByOperationIdResolvesOwningSession(@TempDir Path dir) {
        HarnessCommandGateway gw = fileGateway(dir);
        gw.createTask(HarnessTaskSpec.builder().taskId("studio:ses_1").scopeKey("ses_1").title("t").build());
        var execution = gw.createExecution(HarnessExecutionSpec.builder()
                .taskId("studio:ses_1").scopeKey("ses_1").sessionId("ses_1").build());
        WaitRecord wait = gw.ensureWait(execution.getExecutionId(), "studio:ses_1", null,
                WaitType.ASYNC_OPERATION, "gen_42", null, Map.of(), ACTOR);

        Map<String, Object> found = StudioHarnessSliceSupport.findAsyncWaitByOperationId(gw, "gen_42");
        assertNotNull(found);
        assertEquals(wait.getWaitId(), found.get("waitId"));
        assertEquals("ses_1", found.get("sessionId"));
        assertEquals(execution.getExecutionId(), found.get("executionId"));

        // Open-scope view sees the same wait; resolved waits disappear everywhere.
        assertNotNull(StudioHarnessSliceSupport.findOpenAsyncWait(gw, "ses_1"));
        assertNull(StudioHarnessSliceSupport.findOpenAsyncWait(gw, "other-session"));
        gw.deliverWait(wait.getWaitId(), Map.of("ok", true), ACTOR);
        assertNull(StudioHarnessSliceSupport.findAsyncWaitByOperationId(gw, "gen_42"));
        assertNull(StudioHarnessSliceSupport.findOpenAsyncWait(gw, "ses_1"));
        assertNull(StudioHarnessSliceSupport.findAsyncWaitByOperationId(gw, "gen_other"));
    }

    @Test
    void patchAsyncToolOutputRewritesPendingCallOutput() {
        InMemoryAgentSessionStore store = new InMemoryAgentSessionStore();
        Map<String, Object> pending = new java.util.HashMap<>(Map.of(
                "type", "function_call_output", "call_id", "call_9",
                "output", "{\"taskId\":\"gen_42\",\"status\":\"submitted\"}"));
        Map<String, Object> other = new java.util.HashMap<>(Map.of(
                "type", "function_call_output", "call_id", "call_1",
                "output", "{\"taskId\":\"gen_1\",\"status\":\"submitted\"}"));
        store.save(new AgentSessionSnapshot(
                new AgentSessionMetadata("ai4j_ses_1", 1L, 1L, Map.of("userId", "user_1")),
                new io.github.lnyocly.ai4j.agent.memory.MemorySnapshot(
                        new java.util.ArrayList<>(List.of(pending, other)), null),
                null));
        WaitRecord wait = WaitRecord.builder().waitId("w_a")
                .type(WaitType.ASYNC_OPERATION).operationId("gen_42").build();

        assertTrue(StudioHarnessSliceSupport.patchAsyncToolOutput(
                store, durableState(), wait, "{\"ok\":true,\"status\":\"succeeded\"}"));
        assertEquals("{\"ok\":true,\"status\":\"succeeded\"}", pending.get("output"));
        assertEquals("{\"taskId\":\"gen_1\",\"status\":\"submitted\"}", other.get("output"),
                "a foreign operationId must never be patched");

        // Already-delivered output no longer carries the operationId — no re-patch.
        assertFalse(StudioHarnessSliceSupport.patchAsyncToolOutput(
                store, durableState(), wait, "{\"ok\":true}"));
    }

    @Test
    void patchAsyncToolOutputNeverHitsTheApprovalMarker() {
        // Live-DB regression: the approval marker embeds the SAME taskId in its
        // delivery JSON; a bare operationId-substring match would patch the
        // approval round's output instead of the pending call's.
        InMemoryAgentSessionStore store = new InMemoryAgentSessionStore();
        Map<String, Object> approvalOut = new java.util.HashMap<>(Map.of(
                "type", "function_call_output", "call_id", "call_approval",
                "output", "HARNESS_APPROVAL_GRANTED: retry the approved tool call. "
                        + "delivery={\"approved\":true,\"taskId\":\"gen_42\"}"));
        Map<String, Object> pending = new java.util.HashMap<>(Map.of(
                "type", "function_call_output", "call_id", "call_retry",
                "output", "{\"ok\":true,\"status\":\"submitted\",\"taskId\":\"gen_42\"}"));
        store.save(new AgentSessionSnapshot(
                new AgentSessionMetadata("ai4j_ses_1", 1L, 1L, Map.of("userId", "user_1")),
                new io.github.lnyocly.ai4j.agent.memory.MemorySnapshot(
                        new java.util.ArrayList<>(List.of(approvalOut, pending)), null),
                null));
        WaitRecord wait = WaitRecord.builder().waitId("w_a")
                .type(WaitType.ASYNC_OPERATION).operationId("gen_42").build();

        assertTrue(StudioHarnessSliceSupport.patchAsyncToolOutput(
                store, durableState(), wait, "{\"ok\":false,\"status\":\"failed\"}"));
        assertTrue(String.valueOf(approvalOut.get("output")).startsWith("HARNESS_APPROVAL_GRANTED"),
                "the approval marker output must stay untouched");
        assertEquals("{\"ok\":false,\"status\":\"failed\"}", pending.get("output"));
    }

    @Test
    void applyDeliveryAsyncPatchesDurableToolOutput() {
        StudioReactAgentGateway gw = gateway();
        InMemoryAgentSessionStore store = new InMemoryAgentSessionStore();
        Map<String, Object> pending = new java.util.HashMap<>(Map.of(
                "type", "function_call_output", "call_id", "call_9",
                "output", "{\"taskId\":\"gen_42\",\"status\":\"submitted\"}"));
        store.save(new AgentSessionSnapshot(
                new AgentSessionMetadata("ai4j_ses_1", 1L, 1L, Map.of("userId", "user_1")),
                new io.github.lnyocly.ai4j.agent.memory.MemorySnapshot(
                        new java.util.ArrayList<>(List.of(pending)), null),
                null));
        gw.sessionStore(store);
        WaitRecord wait = WaitRecord.builder().waitId("w_a")
                .type(WaitType.ASYNC_OPERATION).operationId("gen_42").build();

        HarnessAdapterDelivery delivery = gw.applyDelivery(durableState(), wait,
                Map.of("ok", true, "status", "succeeded", "taskId", "gen_42"));
        assertTrue(delivery.isReplacedPendingResult(),
                "the terminal task result replaces the pending tool output");
        assertTrue(String.valueOf(pending.get("output")).contains("succeeded"));

        // Without the wait's operationId there is nothing to correlate — no patch.
        WaitRecord anonymous = WaitRecord.builder().waitId("w_b")
                .type(WaitType.ASYNC_OPERATION).build();
        assertFalse(gw.applyDelivery(durableState(), anonymous, Map.of("ok", true))
                .isReplacedPendingResult());
    }

    @Test
    void sliceRunAppliesHostSkillSelectionToBareResumeRequest() {
        // deliver() resumes with a bare AgentRequest(input); the slice must restore
        // the host turn's skill selection and run/session correlation ids.
        AgentRequest bare = AgentRequest.builder().input("answer text").build();
        AgentRequest filled = StudioHarnessSliceSupport.applySliceDefaults(bare, chatRequest());
        assertEquals(List.of("skill_a"), filled.getSelectedSkills());
        assertEquals("answer text", filled.getInput());
        assertEquals("run_1", filled.getMetadataString(AgentRequest.METADATA_KEY_RUN_ID));
        assertEquals("ses_1", filled.getMetadataString(AgentRequest.METADATA_KEY_SESSION_ID));

        AgentRequest own = AgentRequest.builder().input("x")
                .selectedSkills(List.of("own"))
                .metadata(Map.of(AgentRequest.METADATA_KEY_RUN_ID, "run_h"))
                .build();
        AgentRequest merged = StudioHarnessSliceSupport.applySliceDefaults(own, chatRequest());
        assertEquals("run_h", merged.getMetadataString(AgentRequest.METADATA_KEY_RUN_ID),
                "an explicit harness runId is preserved");
        assertEquals("ses_1", merged.getMetadataString(AgentRequest.METADATA_KEY_SESSION_ID));

        AgentRequest full = AgentRequest.builder().input("x")
                .selectedSkills(List.of("own"))
                .metadata(Map.of(
                        AgentRequest.METADATA_KEY_RUN_ID, "run_h",
                        AgentRequest.METADATA_KEY_SESSION_ID, "ses_h"))
                .build();
        assertSame(full, StudioHarnessSliceSupport.applySliceDefaults(full, chatRequest()),
                "harness-provided fields win over the host turn defaults");
    }
}
