package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.permission.AgentApprovalRequiredException;
import io.github.lnyocly.ai4j.agent.permission.AgentPermissionDecision;
import io.github.lnyocly.ai4j.agent.permission.AgentPermissionRequest;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.agent.tool.AgentToolExecution;
import io.github.lnyocly.ai4j.agent.tool.AgentToolExecutionStatus;
import io.github.lnyocly.ai4j.agent.tool.AgentToolResult;
import io.github.lnyocly.zhiying.domain.agent.model.AgentPermissionMode;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.serial.SerialTaskPolicy;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.GenerationIntentPreflightPort;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationBatchRequest;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** request_generation execution: batch validation, callId grant matching and tool output. */
final class GenerationIntentToolHandler {

    private final ObjectMapper objectMapper;
    private final GenerationIntentPreflightPort preflight;

    GenerationIntentToolHandler(ObjectMapper objectMapper, GenerationIntentPreflightPort preflight) {
        this.objectMapper = objectMapper;
        this.preflight = preflight;
    }

    AgentToolExecution start(AgentToolCall call) throws Exception {
        AgentTurnContext ctx = AgentTurnContext.get();
        if (ctx == null) {
            throw new IllegalStateException("AgentTurnContext missing");
        }
        if (ctx.getPermissionMode() == AgentPermissionMode.READ_ONLY) {
            return completed(call, AgentToolExecutionStatus.FAILED, write(HostApprovalDenials.blocked(
                    "Session permission is read_only: request_generation is disabled. "
                            + "Ask the user to switch permission to request_approval.")));
        }
        Map<String, Object> args = readArgs(call.getArguments());
        GenerationBatchRequest.Parsed batch = GenerationBatchRequest.parse(args);
        if (!batch.structuralErrors().isEmpty()) {
            return failed(call, "GENERATION_BATCH_INVALID", String.join("; ", batch.structuralErrors()));
        }
        // Legacy flat calls keep their existing path (server still validates at approval).
        if (!batch.legacy() && preflight != null) {
            List<String> errors = preflight.validate(ctx.getUserId(), projectId(ctx), batch);
            if (!errors.isEmpty()) {
                return failed(call, "GENERATION_PREFLIGHT_FAILED", String.join("; ", errors));
            }
        }
        AgentTurnContext.ApprovalGrant grant = grantFor(ctx, call, args);
        if (grant == null) {
            throw requireApproval(call, "creating a generation task requires user approval");
        }
        if (!grant.approved()) {
            return completed(call, AgentToolExecutionStatus.COMPLETED, write(HostApprovalDenials.denied(
                    grant.delivery(), "User declined this generation request; do not retry the same request.")));
        }
        Map<String, Object> delivery = grant.delivery() == null ? Map.of() : grant.delivery();
        Object cached = delivery.get("taskResult");
        if (cached instanceof Map<?, ?>) {
            return completed(call, AgentToolExecutionStatus.COMPLETED, write(cached));
        }
        // All items already terminal (reuse hits): no worker will wake this batch, so
        // return the summary synchronously instead of parking a wait nobody delivers.
        Object batchSummary = delivery.get("batchSummary");
        if (batchSummary instanceof Map<?, ?>) {
            return completed(call, AgentToolExecutionStatus.COMPLETED, write(batchSummary));
        }
        if (delivery.get("batchId") != null) {
            List<?> taskIds = delivery.get("taskIds") instanceof List<?> list ? list : List.of();
            return AgentToolExecution.pending(String.valueOf(delivery.get("batchId")), null,
                    write(batchSubmitted(delivery, taskIds)));
        }
        Object rawTaskId = delivery.get("taskId");
        String taskId = rawTaskId == null ? null : String.valueOf(rawTaskId);
        if (taskId == null || taskId.isBlank()) {
            return failed(call, "GENERATION_TASK_MISSING",
                    "approval granted but no generation task was recorded");
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("status", "submitted");
        out.put("taskId", taskId);
        out.put("callId", call.getCallId());
        Integer episodeIndex = StudioEpisodeTaskHost.intOrNull(args.get(SerialTaskPolicy.EPISODE_INDEX_ARG));
        if (episodeIndex != null && episodeIndex >= 1) {
            StudioEpisodeTaskHost.applyFromDeclOrSkip(StudioHarnessRuntime.get(), objectMapper,
                    ctx.getWorkspaceId(), new StudioEpisodeTaskHost.EpisodeDecl(episodeIndex, null),
                    SerialTaskPolicy.EVENT_GEN_STARTED, null);
            out.put("episodeTaskId", SerialTaskPolicy.episodeTaskId(ctx.getWorkspaceId(), episodeIndex));
        }
        out.put("message", "Generation task submitted; the host delivers the terminal result asynchronously. "
                + "Do not retry this call.");
        return AgentToolExecution.pending(taskId, null, write(out), null, null);
    }

    private Map<String, Object> batchSubmitted(Map<String, Object> delivery, List<?> taskIds) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("status", "submitted");
        out.put("batchId", delivery.get("batchId"));
        out.put("taskIds", taskIds);
        out.put("items", delivery.getOrDefault("items", List.of()));
        out.put("approvedIndexes", delivery.getOrDefault("approvedIndexes", List.of()));
        if (delivery.get("userOverrides") instanceof List<?> overrides && !overrides.isEmpty()) {
            out.put("userOverrides", overrides);
        }
        out.put("message", "Generation batch submitted. Tasks run independently; do not resend the same items.");
        return out;
    }

    private AgentTurnContext.ApprovalGrant grantFor(AgentTurnContext ctx, AgentToolCall call,
                                                    Map<String, Object> args) {
        AgentTurnContext.ApprovalGrant grant = ctx.getApprovalGrant();
        if (grant == null || !call.getName().equals(grant.toolName())) {
            return null;
        }
        if (grant.callId() != null && call.getCallId() != null) {
            return grant.callId().equals(call.getCallId()) ? grant : null;
        }
        return grant.arguments() != null && grant.arguments().equals(args) ? grant : null;
    }

    private static AgentApprovalRequiredException requireApproval(AgentToolCall call, String reason) {
        AgentPermissionRequest request = AgentPermissionRequest.builder().toolCall(call).build();
        return new AgentApprovalRequiredException("tool requires host approval: " + call.getName(),
                request, AgentPermissionDecision.requireApproval(reason));
    }

    private AgentToolExecution failed(AgentToolCall call, String code, String error) throws Exception {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", false);
        out.put("status", "failed");
        out.put("error", Map.of("code", code, "message", error));
        return completed(call, AgentToolExecutionStatus.FAILED, write(out));
    }

    private AgentToolExecution completed(AgentToolCall call, AgentToolExecutionStatus status, String output) {
        return AgentToolExecution.completed(AgentToolResult.builder()
                .name(call.getName())
                .callId(call.getCallId())
                .output(output)
                .status(status)
                .build());
    }

    private Map<String, Object> readArgs(String raw) {
        try {
            return objectMapper.readValue(raw == null ? "{}" : raw, new TypeReference<>() {
            });
        } catch (Exception exception) {
            return Map.of();
        }
    }

    private String write(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private static String projectId(AgentTurnContext ctx) {
        return ctx.getProjectId() == null || ctx.getProjectId().isBlank()
                ? "project_agent" : ctx.getProjectId();
    }
}
