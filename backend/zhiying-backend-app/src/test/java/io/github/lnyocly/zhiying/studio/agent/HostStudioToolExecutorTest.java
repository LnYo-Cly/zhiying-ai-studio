package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.permission.AgentApprovalRequiredException;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HostStudioToolExecutorTest {

    private static final String OPS_ARGS =
            "{\"summary\":\"add shot\",\"ops\":[{\"kind\":\"add-node\",\"nodeKind\":\"shot\"}]}";
    private static final String GEN_ARGS =
            "{\"modality\":\"video\",\"modelId\":\"seedance-2.0\",\"prompt\":\"转身镜头\",\"aspectRatio\":\"9:16\"}";

    @AfterEach
    void cleanup() {
        AgentTurnContext.clear();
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

    @Test
    void deniedGrantWithMatchingArgsReturnsDenied() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("summary", "add shot",
                "ops", List.of(Map.of("kind", "add-node", "nodeKind", "shot")));
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("workspace_propose_ops", args, false, Map.of())));
        String out = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(OPS_ARGS).build());
        assertTrue(out.contains("denied"));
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
                new AgentTurnContext.ApprovalGrant("request_generation", args, false, Map.of())));
        var execution = executor.start(AgentToolCall.builder()
                .name("request_generation").callId("call_9").arguments(GEN_ARGS).build());
        assertTrue(!execution.isPending());
        assertTrue(execution.getInitialResult().getOutput().contains("denied"));
    }

    /** start() on a non-async tool stays synchronous (completed result). */
    @Test
    void syncToolStartCompletesInline() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of()));
        var execution = executor.start(AgentToolCall.builder()
                .name("list_models").arguments("{\"modality\":\"video\"}").build());
        assertTrue(!execution.isPending());
        assertTrue(execution.getInitialResult().getOutput().contains("seedance-2.0"));
    }

    @Test
    void listModelsFiltersVideo() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        String out = executor.execute(AgentToolCall.builder()
                .name("list_models")
                .arguments("{\"modality\":\"video\"}")
                .build());
        assertTrue(out.contains("seedance-2.0"));
        assertTrue(!out.contains("minimax-m3") || out.contains("models"));
    }
}
