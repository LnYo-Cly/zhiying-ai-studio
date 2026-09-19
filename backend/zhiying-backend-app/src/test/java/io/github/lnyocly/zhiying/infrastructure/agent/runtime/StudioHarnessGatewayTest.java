package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.agent.AgentRequest;
import io.github.lnyocly.ai4j.harness.HarnessAdapterDelivery;
import io.github.lnyocly.ai4j.harness.HarnessAdapterState;
import io.github.lnyocly.ai4j.harness.HarnessActor;
import io.github.lnyocly.ai4j.harness.HarnessCommandGateway;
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

    @Test
    void snapshotExportsRecoveryPayload() {
        StudioHarnessSliceSupport.LiveSlice slice = new StudioHarnessSliceSupport.LiveSlice(
                chatRequest(), null, ModelProtocol.OPENAI_CHAT_COMPLETIONS, null);
        HarnessAdapterState state = new StudioHarnessSliceSupport.SliceSession(slice, null, null).snapshot();
        assertEquals(StudioHarnessSliceSupport.ADAPTER_TYPE, state.getAdapterType());
        assertEquals("ai4j_ses_1", state.getSessionId());
        assertEquals("user_1", state.getPayload().get("userId"));
        assertEquals("ws_1", state.getPayload().get("workspaceId"));
        assertEquals("ses_1", state.getPayload().get("sessionId"));
        assertEquals("provider_a", state.getPayload().get("providerId"));
        assertEquals("model_a", state.getPayload().get("modelId"));
        assertEquals("openai_chat_completions", state.getPayload().get("protocol"));
    }

    @Test
    void findOpenUserWaitScopesAndFilters(@TempDir Path dir) {
        HarnessCommandGateway gw = fileGateway(dir);
        gw.createTask(HarnessTaskSpec.builder().taskId("studio:ses_1").scopeKey("ses_1").title("t").build());
        var execution = gw.createExecution(HarnessExecutionSpec.builder()
                .taskId("studio:ses_1").scopeKey("ses_1").sessionId("ses_1").build());
        assertNull(StudioHarnessSliceSupport.findOpenUserWait(gw, "ses_1"));

        WaitRecord userWait = gw.ensureWait(execution.getExecutionId(), "studio:ses_1", null,
                WaitType.USER_INPUT, null, null, Map.of("request", Map.of("callId", "c1")), ACTOR);
        gw.ensureWait(execution.getExecutionId(), "studio:ses_1", null,
                WaitType.EXTERNAL_EVENT, "op_1", null, Map.of(), ACTOR);

        WaitRecord found = StudioHarnessSliceSupport.findOpenUserWait(gw, "ses_1");
        assertNotNull(found);
        assertEquals(userWait.getWaitId(), found.getWaitId());
        assertNull(StudioHarnessSliceSupport.findOpenUserWait(gw, "other-session"),
                "waits must be scoped to their own session");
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
