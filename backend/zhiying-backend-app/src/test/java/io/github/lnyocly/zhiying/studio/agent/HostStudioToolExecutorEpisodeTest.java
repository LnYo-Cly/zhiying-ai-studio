package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.permission.AgentApprovalRequiredException;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.harness.HarnessActor;
import io.github.lnyocly.ai4j.harness.HarnessCommandGateway;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.ai4j.harness.HarnessPersistence;
import io.github.lnyocly.ai4j.harness.HarnessTaskSpec;
import io.github.lnyocly.ai4j.harness.TaskRecord;
import io.github.lnyocly.zhiying.domain.agent.model.AgentPermissionMode;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.StudioHarnessRuntime;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** P1 episode binding: opening 野-op rejection, task ensure, approval stamping. */
class HostStudioToolExecutorEpisodeTest {

    private static final String PLAIN_OPS =
            "{\"summary\":\"add shot\",\"ops\":[{\"kind\":\"add-node\",\"nodeKind\":\"shot\"}]}";
    private static final String EPISODE_OPS = "{\"summary\":\"ep2 boards\","
            + "\"episode\":{\"index\":2,\"title\":\"EP2\"},"
            + "\"ops\":[{\"kind\":\"add-node\",\"nodeKind\":\"shot\"}]}";
    private static final String EPISODE_GEN = "{\"modality\":\"video\",\"modelId\":\"seedance-2.0\","
            + "\"prompt\":\"转身镜头\",\"aspectRatio\":\"9:16\",\"episodeIndex\":2}";

    @AfterEach
    void cleanup() {
        AgentTurnContext.clear();
        StudioHarnessRuntime.clear();
    }

    private static void openingCtx() {
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of("opening", true),
                null, AgentPermissionMode.DEFAULT, true));
    }

    private static HarnessCommandGateway gatewayWithSlice(Path dir) {
        HarnessCommandGateway gateway = new HarnessCommandGateway(
                HarnessPersistence.file(dir).getStore(), null, HarnessActor.agent("test-agent"));
        gateway.createTask(HarnessTaskSpec.builder()
                .taskId("studio:ses_1").scopeKey("ses_1").title("t").build());
        StudioHarnessRuntime.set(new HarnessExecutionContext(gateway, "exe_1", "studio:ses_1",
                "ses_1", "ses_1", "run_1", HarnessActor.agent("test-agent"), null));
        return gateway;
    }

    @Test
    void openingBatchWithoutEpisodeIsRejected() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        openingCtx();
        String out = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(PLAIN_OPS).build());
        assertTrue(out.contains("must declare its episode"), out);
    }

    @Test
    void nonOpeningBatchWithoutEpisodeStillSuspends() {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of()));
        assertThrows(AgentApprovalRequiredException.class, () -> executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(PLAIN_OPS).build()));
    }

    @Test
    void malformedEpisodeIsRejected() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of()));
        String out = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(PLAIN_OPS.replace(
                        "\"ops\"", "\"episode\":{\"index\":0},\"ops\"")).build());
        assertTrue(out.contains("episode must be"), out);
    }

    @Test
    void episodeProposeEnsuresTaskAndStampsOnApproval(@TempDir Path dir) throws Exception {
        HarnessCommandGateway gateway = gatewayWithSlice(dir);
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        openingCtx();

        // First attempt suspends for approval but already ensures the episode task.
        assertThrows(AgentApprovalRequiredException.class, () -> executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(EPISODE_OPS).build()));
        TaskRecord ensured = gateway.getTask("ep:ws1:2");
        assertEquals("planning", ensured.getMetadata().get("episodeStatus"));
        assertEquals("EP2", ensured.getMetadata().get("episodeTitle"));

        // Approved resume moves to QUEUED and stamps the task id for the model.
        Map<String, Object> args = Map.of("summary", "ep2 boards",
                "episode", Map.of("index", 2, "title", "EP2"),
                "ops", List.of(Map.of("kind", "add-node", "nodeKind", "shot")));
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of("opening", true),
                new AgentTurnContext.ApprovalGrant("workspace_propose_ops", args, true, Map.of()),
                AgentPermissionMode.DEFAULT, true));
        String out = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(EPISODE_OPS).build());
        assertTrue(out.contains("approved_applied"), out);
        assertTrue(out.contains("ep:ws1:2"), out);
        TaskRecord approved = gateway.getTask("ep:ws1:2");
        assertEquals("queued", approved.getMetadata().get("episodeStatus"));
        assertEquals(1, approved.getMetadata().get("shotCount"));
    }

    @Test
    void approvedGenerationStampsEpisodeAndMovesRunning(@TempDir Path dir) throws Exception {
        HarnessCommandGateway gateway = gatewayWithSlice(dir);
        gateway.createTask(HarnessTaskSpec.builder().taskId("ep:ws1:2").scopeKey("ses_1").title("EP2")
                .metadata(new java.util.LinkedHashMap<>(Map.of("episodeStatus", "queued"))).build());
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        Map<String, Object> args = Map.of("modality", "video", "modelId", "seedance-2.0",
                "prompt", "转身镜头", "aspectRatio", "9:16", "episodeIndex", 2);
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("request_generation", args, true,
                        Map.of("taskId", "gen_42"))));
        String out = executor.execute(AgentToolCall.builder()
                .name("request_generation").arguments(EPISODE_GEN).build());
        assertTrue(out.contains("submitted"), out);
        assertTrue(out.contains("ep:ws1:2"), out);
        assertEquals("running", gateway.getTask("ep:ws1:2").getMetadata().get("episodeStatus"));
    }
}
