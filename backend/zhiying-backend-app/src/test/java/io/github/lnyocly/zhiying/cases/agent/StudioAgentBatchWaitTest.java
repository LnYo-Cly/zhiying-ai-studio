package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Y7-PR2: a batch wait parks on its batchId and emits only the batch lifecycle events. */
class StudioAgentBatchWaitTest {

    private final AgentRunEventBus bus = new AgentRunEventBus();
    private final StudioAgentPayloadMapper payloads = new StudioAgentPayloadMapper(new ObjectMapper());
    private final AgentRunRepository runs = (AgentRunRepository) Proxy.newProxyInstance(
            getClass().getClassLoader(), new Class<?>[] { AgentRunRepository.class },
            (proxy, method, args) -> switch (method.getName()) {
                case "finish" -> 1;
                default -> throw new UnsupportedOperationException(method.getName());
            });

    @Test
    void batchWaitParksOnBatchIdAndEmitsBatchSubmitted() {
        AgentRunEntity run = run();
        AgentRuntimePort.AgentAsyncOperationException asyncEx = async(
                "{\"ok\":true,\"status\":\"submitted\",\"batchId\":\"batch_9\","
                        + "\"items\":[{\"index\":0,\"taskId\":\"gen_a\",\"status\":\"queued\"}]}");

        assertTrue(StudioAgentBatchWait.park(bus, payloads, runs, run, asyncEx));

        assertEquals("waiting_async", run.getStatus());
        assertTrue(run.getResultJson().contains("\"batchId\":\"batch_9\""), run.getResultJson());
        List<AgentRunEventBus.Entry> events = events("run_1");
        assertEquals(List.of("batch.submitted", "run.waiting_async"),
                events.stream().map(AgentRunEventBus.Entry::type).toList());
        assertEquals("batch_9", events.get(1).payload().get("batchId"));
        assertEquals("batch_9", events.get(1).payload().get("operationId"));
    }

    @Test
    void singleTaskWaitIsLeftToTheExistingPath() {
        AgentRunEntity run = run();
        AgentRuntimePort.AgentAsyncOperationException asyncEx = async(
                "{\"ok\":true,\"status\":\"submitted\",\"taskId\":\"gen_42\"}");

        assertFalse(StudioAgentBatchWait.park(bus, payloads, runs, run, asyncEx));

        assertEquals("queued", run.getStatus());
        assertTrue(events("run_1").isEmpty());
    }

    private List<AgentRunEventBus.Entry> events(String runId) {
        List<AgentRunEventBus.Entry> events = new ArrayList<>();
        bus.subscribe(runId, 0, events::add);
        return events;
    }

    private static AgentRuntimePort.AgentAsyncOperationException async(String initialOutput) {
        return new AgentRuntimePort.AgentAsyncOperationException("w_1", "batch_9", "request_generation",
                Map.of("initialOutput", initialOutput));
    }

    private static AgentRunEntity run() {
        AgentRunEntity run = new AgentRunEntity();
        run.setId("run_1");
        run.setSessionId("ses_1");
        run.setUserId("u_1");
        run.setStatus("queued");
        run.setTriggerKind("resume_approval");
        run.setResultJson("{}");
        return run;
    }
}
