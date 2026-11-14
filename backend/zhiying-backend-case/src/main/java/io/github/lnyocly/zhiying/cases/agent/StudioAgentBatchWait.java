package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentRunRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;

import java.util.List;
import java.util.Map;

/**
 * Y7-PR2: the turn parked on an ASYNC_OPERATION whose operationId is a batchId.
 * The batch (not an individual task) owns the wake, so the run is parked on the
 * batch id and the old run's SSE gets {@code batch.submitted} + {@code run.waiting_async}
 * with batchId — never a {@code generation.submitted} whose taskId is a batch.
 */
final class StudioAgentBatchWait {

    private StudioAgentBatchWait() {
    }

    /** @return true when the wait belongs to a batch (parked here, caller must stop). */
    static boolean park(AgentRunEventBus bus, StudioAgentPayloadMapper payloads,
                        AgentRunRepository runs, AgentRunEntity run,
                        AgentRuntimePort.AgentAsyncOperationException asyncEx) {
        Object initial = asyncEx.getPayload().get("initialOutput");
        Map<String, Object> submitted = initial == null
                ? Map.of() : payloads.readJson(String.valueOf(initial));
        Object batchId = submitted.get("batchId");
        if (batchId == null) {
            return false;
        }
        String waitId = asyncEx.getWaitId() == null ? "" : asyncEx.getWaitId();
        run.setStatus("waiting_async");
        run.setResultJson(payloads.writeJson(Map.of(
                "waitId", waitId, "operationId", batchId, "batchId", batchId)));
        run.setFinishedAt(null);
        if (runs.finish(run) == 0) {
            return true;
        }
        bus.publish(run.getId(), "batch.submitted", Map.of(
                "batchId", batchId,
                "waitId", waitId,
                "items", submitted.getOrDefault("items", List.of())));
        bus.publish(run.getId(), "run.waiting_async", Map.of(
                "waitId", waitId, "operationId", batchId, "batchId", batchId));
        return true;
    }
}
