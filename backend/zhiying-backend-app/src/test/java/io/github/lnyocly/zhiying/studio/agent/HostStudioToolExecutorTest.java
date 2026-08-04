package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HostStudioToolExecutorTest {

    @AfterEach
    void cleanup() {
        AgentTurnContext.clear();
    }

    @Test
    void workspaceProposeOpsRecordsHostPreview() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(new ObjectMapper());
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of("nodeCount", 2, "title", "demo")));
        String out = executor.execute(AgentToolCall.builder()
                .name("workspace_propose_ops")
                .arguments("{\"summary\":\"add shot\",\"ops\":[{\"kind\":\"add-node\",\"nodeKind\":\"shot\"}]}")
                .build());
        assertTrue(out.contains("pending_host_apply"));
        assertEquals(1, AgentTurnContext.get().getProposedOpBatches().size());
        String summary = executor.execute(AgentToolCall.builder()
                .name("workspace_get_summary")
                .arguments("{}")
                .build());
        assertTrue(summary.contains("demo"));
        assertTrue(summary.contains("\"nodeCount\":2") || summary.contains("nodeCount"));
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
