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
import io.github.lnyocly.ai4j.agent.tool.AsyncToolExecutor;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.ai4j.harness.HarnessManagementToolExecutor;
import io.github.lnyocly.ai4j.harness.HarnessToolNames;
import io.github.lnyocly.ai4j.harness.HarnessToolRegistry;
import io.github.lnyocly.ai4j.platform.openai.tool.Tool;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.model.AgentPermissionMode;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SerialTaskPort;
import io.github.lnyocly.zhiying.domain.agent.serial.SerialTaskPolicy;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Project-local Root Agent tools:
 * - ask_user (AskUserQuestion-style host pause)
 * - workspace_get_summary / workspace_propose_ops (canvas co-pilot)
 * - list_models / request_generation (modality catalog + generation intent)
 */
public class HostStudioToolExecutor implements AsyncToolExecutor {

    public static final String ASK_USER = "ask_user";
    public static final String WORKSPACE_GET_SUMMARY = "workspace_get_summary";
    public static final String WORKSPACE_PROPOSE_OPS = "workspace_propose_ops";
    public static final String LIST_MODELS = "list_models";
    public static final String REQUEST_GENERATION = "request_generation";
    public static final String SERIAL_FAN_OUT = "serial_fan_out";
    public static final String SERIAL_STATUS = "serial_status";

    /** Tools whose calls suspend the turn on a durable Wait(APPROVAL) until the host delivers a decision. */
    public static final Set<String> APPROVAL_GATED_TOOLS = Set.of(WORKSPACE_PROPOSE_OPS, REQUEST_GENERATION);

    /**
     * H5 whitelist: durable-memory governance tools the studio agent may call.
     * Read + memory-write surfaces are open; self-governance surfaces
     * (task_manage/control_request/submission_request) stay closed — an agent
     * must not manage its own lifecycle, fabricate waits, or submit itself for
     * review. decision_propose is safe because the ai4j layer already rejects
     * resolve from an agent actor.
     */
    public static final Set<String> HARNESS_TOOLS_ENABLED = Set.of(
            HarnessToolNames.CONTEXT_GET,
            HarnessToolNames.FACT_RECORD,
            HarnessToolNames.DECISION_PROPOSE,
            HarnessToolNames.EVIDENCE_RECORD,
            HarnessToolNames.RELATION_MANAGE);

    private final ObjectMapper objectMapper;
    private final HostAskUserToolExecutor askUserToolExecutor;
    private final SerialTaskPort serialTasks;
    private final HostSerialToolExecutor serialToolExecutor;

    public HostStudioToolExecutor(ObjectMapper objectMapper) {
        this(objectMapper, null);
    }

    public HostStudioToolExecutor(ObjectMapper objectMapper, SerialTaskPort serialTasks) {
        this.objectMapper = objectMapper;
        this.askUserToolExecutor = new HostAskUserToolExecutor(objectMapper);
        this.serialTasks = serialTasks;
        this.serialToolExecutor = new HostSerialToolExecutor(objectMapper, serialTasks);
    }

    public static List<Object> allToolSpecs() {
        List<Object> tools = new ArrayList<>();
        tools.add(HostAskUserToolExecutor.toolSpec());
        tools.add(tool(WORKSPACE_GET_SUMMARY,
                "Read a compact summary of the current canvas/workspace snapshot provided by the host for this turn.",
                Map.of(),
                List.of()));
        tools.add(tool(WORKSPACE_PROPOSE_OPS,
                "Propose structured canvas operations for the host to preview/apply. Do not claim they are already applied.",
                Map.of(
                        "summary", prop("string", "Human-readable summary of the proposed changes"),
                        "episode", prop("object", "Episode declaration {index:int>=1, title?:string}. "
                                + "REQUIRED on the opening batch (first turn on an empty canvas) so the batch "
                                + "attaches to its episode task; pass it on follow-up batches of the same episode, "
                                + "omit it for unrelated canvas edits."),
                        "ops", prop("array", "Array of op objects. kind is one of: add-node {nodeKind, title?, detail?, config?}; "
                                + "update-node {nodeId, title?, detail?, config?}; delete-node {nodeId}; "
                                + "connect-nodes {sourceNodeId, targetNodeId, edgeKind?}; select-nodes {nodeIds[] or nodeId}; "
                                + "upsert-worldbook-entry {entry:{kind:character|scene|relationship|rule|timeline, title, summary, details?, tags?, hard?}} "
                                + "— promote durable project worldview facts (characters, scenes, rules) into the project worldbook; "
                                + "timeline ops edit the TimelineProject inside a smart-clip node (tracks[]→clips[], times in seconds): "
                                + "timeline.split {nodeId, atSeconds, clipIds?}; "
                                + "timeline.trim {nodeId, clipId, edge:\"start\"|\"end\", toSeconds}; "
                                + "timeline.removeClips {nodeId, clipIds[]}; "
                                + "timeline.moveClip {nodeId, clipId, trackId?, startSeconds}; "
                                + "timeline.duplicateClips {nodeId, clipIds[], dtSeconds}; "
                                + "timeline.updateClip {nodeId, clipId, patch{title?,text?,volume?,transitionOut?:\"cut\"|\"dissolve\",transitionMs?,start?,duration?}}; "
                                + "timeline.addCaption {nodeId, start, duration, text, title?}; "
                                + "timeline.setTrackFlag {nodeId, trackId, muted?, hidden?, locked?, name?}. "
                                + "Second-valued fields accept a number or a seconds string like \"12.5\" or \"1:23\".")
                ),
                List.of("summary", "ops")));
        tools.add(tool(LIST_MODELS,
                "List available generation/chat models by modality for the product catalog.",
                Map.of("modality", prop("string", "chat|image|video|embedding or empty for all")),
                List.of()));
        tools.add(tool(REQUEST_GENERATION,
                "Request an image/video generation task intent. Host validates credits and adapters; may require confirmation.",
                Map.of(
                        "modality", prop("string", "image or video"),
                        "modelId", prop("string", "Catalog model id such as agnes-video-2.5-flash or agnes-image-2.5-flash"),
                        "prompt", prop("string", "Generation prompt"),
                        "aspectRatio", prop("string", "Optional aspect ratio e.g. 9:16"),
                        "episodeIndex", prop("integer", "Optional episode index (int>=1): pass through when "
                                + "this generation belongs to an episode so admin can group it; omit otherwise")
                ),
                List.of("modality", "modelId", "prompt")));
        tools.addAll(HostSerialToolExecutor.toolSpecs());
        tools.addAll(managementToolSpecs());
        return tools;
    }

    /**
     * Whitelisted harness_* tool specs reusing ai4j's own definitions; the
     * closed self-governance names never reach the model's tool list.
     */
    private static List<Object> managementToolSpecs() {
        List<Object> out = new ArrayList<>();
        for (Object spec : new HarnessToolRegistry(null).getTools()) {
            if (spec instanceof Tool tool && tool.getFunction() != null
                    && HARNESS_TOOLS_ENABLED.contains(tool.getFunction().getName())) {
                out.add(spec);
            }
        }
        return out;
    }

    @Override
    public String execute(AgentToolCall call) throws Exception {
        if (call == null || call.getName() == null) {
            throw new IllegalArgumentException("tool call required");
        }
        if (HarnessToolNames.isManagementTool(call.getName())) {
            AgentToolExecution execution = startManagement(call);
            AgentToolResult result = execution == null ? null : execution.await();
            return result == null ? "" : result.getOutput();
        }
        return switch (call.getName()) {
            case ASK_USER -> askUserToolExecutor.execute(call);
            case WORKSPACE_GET_SUMMARY -> workspaceGetSummary();
            case WORKSPACE_PROPOSE_OPS -> workspaceProposeOps(call);
            case LIST_MODELS -> listModels(call);
            case REQUEST_GENERATION -> requestGeneration(call);
            case SERIAL_FAN_OUT, SERIAL_STATUS -> serialToolExecutor.execute(call);
            default -> throw new IllegalArgumentException("unsupported tool: " + call.getName());
        };
    }

    /**
     * Whitelisted harness_* calls delegate to ai4j's management executor under
     * the current slice's HarnessExecutionContext (published by SliceSession).
     * Closed names and context-less invocations fail explicitly — a model can
     * hallucinate a tool name, so the whitelist is enforced at execution time,
     * not only in the advertised spec list.
     */
    private AgentToolExecution startManagement(AgentToolCall call) throws Exception {
        if (!HARNESS_TOOLS_ENABLED.contains(call.getName())) {
            throw new IllegalArgumentException(
                    "harness management tool is not enabled for this agent: " + call.getName());
        }
        HarnessExecutionContext context = StudioHarnessRuntime.get();
        if (context == null) {
            throw new IllegalStateException(
                    "harness management tools require a harness-governed execution");
        }
        return new HarnessManagementToolExecutor(context).start(call);
    }

    /**
     * H4 async boundary: request_generation is a real asynchronous operation.
     * Once approved it returns a durable pending handle (operationId = taskId) and
     * NO JVM-local completion — the generation worker delivers the terminal task
     * result into the wait, so a restart never loses the continuation. Every other
     * tool stays synchronous and delegates to {@link #execute}.
     */
    @Override
    public AgentToolExecution start(AgentToolCall call) throws Exception {
        if (call == null || call.getName() == null) {
            throw new IllegalArgumentException("tool call required");
        }
        if (HarnessToolNames.isManagementTool(call.getName())) {
            return startManagement(call);
        }
        if (REQUEST_GENERATION.equals(call.getName())) {
            return startRequestGeneration(call);
        }
        return AgentToolExecution.completed(AgentToolResult.builder()
                .name(call.getName())
                .callId(call.getCallId())
                .output(execute(call))
                .status(AgentToolExecutionStatus.COMPLETED)
                .build());
    }

    private String workspaceGetSummary() throws Exception {
        AgentTurnContext ctx = requireCtx();
        Map<String, Object> snap = ctx.getWorkspaceSnapshot();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("workspaceId", ctx.getWorkspaceId());
        out.put("userId", ctx.getUserId());
        out.put("nodeCount", asInt(snap.get("nodeCount")));
        out.put("edgeCount", asInt(snap.get("edgeCount")));
        out.put("title", snap.getOrDefault("title", ""));
        out.put("prompt", snap.getOrDefault("prompt", ""));
        out.put("selectedNodeId", snap.get("selectedNodeId"));
        out.put("nodes", snap.getOrDefault("nodes", List.of()));
        out.put("note", snap.isEmpty()
                ? "Host did not attach a workspace snapshot this turn; ask the user or proceed with text-only advice."
                : "Snapshot attached by host for this turn only.");
        return objectMapper.writeValueAsString(out);
    }

    private String workspaceProposeOps(AgentToolCall call) throws Exception {
        AgentTurnContext ctx = requireCtx();
        if (ctx.getPermissionMode() == AgentPermissionMode.READ_ONLY) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "status", "blocked",
                    "error", "Session permission is read_only: canvas/worldbook/timeline changes are disabled. "
                            + "Answer with analysis, or ask the user to switch permission to request_approval."));
        }
        Map<String, Object> args = readArgs(call.getArguments());
        String summary = stringVal(args.get("summary"));
        Object ops = args.get("ops");
        if (!(ops instanceof List<?> list) || list.isEmpty()) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "error", "ops array is required and must not be empty"
            ));
        }
        // Fail fast on malformed ops before parking an approval — the host applies
        // these verbatim, so a shape violation must bounce back to the model here
        // instead of reaching the approval card (or worse, the canvas).
        String invalidOp = StudioWorkspaceOps.validate(list);
        if (invalidOp != null) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "error", invalidOp
            ));
        }
        StudioEpisodeTaskHost.EpisodeDecl episode = StudioEpisodeTaskHost.proposeDecl(args);
        if (ctx.isOpening() && episode == null) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "error", "opening batch must declare its episode: pass episode {index:int>=1, title?:string} "
                            + "so the batch attaches to the episode task, then retry the same ops"
            ));
        }
        if (episode == null && args.get(SerialTaskPolicy.EPISODE_ARG) != null) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "error", "episode must be {index:int>=1, title?:string}"
            ));
        }
        if (episode != null) {
            StudioEpisodeTaskHost.applyFromDeclOrSkip(StudioHarnessRuntime.get(), objectMapper,
                    ctx.getWorkspaceId(), episode, SerialTaskPolicy.EVENT_PROPOSE_RECEIVED, null);
        }
        AgentTurnContext.ApprovalGrant grant = grantFor(ctx, call, args);
        if (grant == null) {
            throw requireApproval(call, "canvas ops must be approved by the user before they are applied");
        }
        if (!grant.approved()) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "status", "denied",
                    "error", "User rejected this ops proposal; do not retry the same proposal."
            ));
        }
        // The host-apply receipt travels in the grant delivery: opsApplied/
        // opsSkipped/skippedKinds were counted on the frontend at apply time.
        // Echoing them here persists them on this call's TOOL span (output attr)
        // and lets the resumed model report partial skips honestly.
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("status", "approved_applied");
        out.put("summary", summary == null ? "" : summary);
        out.put("opCount", list.size());
        for (String key : List.of("opsApplied", "opsSkipped", "skippedKinds")) {
            Object value = grant.delivery() == null ? null : grant.delivery().get(key);
            if (value != null) {
                out.put(key, value);
            }
        }
        if (episode != null) {
            StudioEpisodeTaskHost.applyFromDeclOrSkip(StudioHarnessRuntime.get(), objectMapper,
                    ctx.getWorkspaceId(), episode, SerialTaskPolicy.EVENT_OPS_APPROVED,
                    Map.of(SerialTaskPolicy.META_SHOT_COUNT, StudioEpisodeTaskHost.countAddNodes(list)));
            out.put("episodeTaskId", SerialTaskPolicy.episodeTaskId(ctx.getWorkspaceId(), episode.index()));
        }
        out.put("message", "User approved; the host has applied the ops to the canvas.");
        return objectMapper.writeValueAsString(out);
    }

    private String listModels(AgentToolCall call) throws Exception {
        Map<String, Object> args = readArgs(call.getArguments());
        String modality = stringVal(args.get("modality"));
        // Lightweight static view of the enabled catalog; authoritative list remains HTTP /studio/models.
        List<Map<String, Object>> items = new ArrayList<>();
        items.add(Map.of("id", "agnes-2.5-flash", "modality", "chat", "protocol", "openai_chat_completions", "enabled", true));
        items.add(Map.of("id", "agnes-video-2.5-flash", "modality", "video", "protocol", "provider_native", "enabled", true));
        items.add(Map.of("id", "agnes-image-2.5-flash", "modality", "image", "protocol", "provider_native", "enabled", true));
        items.add(Map.of("id", "local-chatterbox", "modality", "audio", "protocol", "provider_native", "enabled", true));
        if (modality != null && !modality.isBlank()) {
            String m = modality.toLowerCase();
            items = items.stream().filter(it -> m.equals(String.valueOf(it.get("modality")))).toList();
        }
        return objectMapper.writeValueAsString(Map.of("models", items));
    }

    private String requestGeneration(AgentToolCall call) throws Exception {
        AgentToolExecution execution = startRequestGeneration(call);
        AgentToolResult result = execution.await();
        return result == null ? "" : result.getOutput();
    }

    /**
     * Approved generation intent → durable pending handle. The taskId (created at
     * approval-delivery time) becomes the wait's operationId; the worker owns the
     * terminal transition and delivers the result, resuming the same execution.
     */
    private AgentToolExecution startRequestGeneration(AgentToolCall call) throws Exception {
        if (requireCtx().getPermissionMode() == AgentPermissionMode.READ_ONLY) {
            return AgentToolExecution.completed(AgentToolResult.builder()
                    .name(call.getName())
                    .callId(call.getCallId())
                    .output(objectMapper.writeValueAsString(Map.of(
                            "ok", false,
                            "status", "blocked",
                            "error", "Session permission is read_only: generation requests are disabled. "
                                    + "Ask the user to switch permission to request_approval.")))
                    .status(AgentToolExecutionStatus.FAILED)
                    .build());
        }
        Map<String, Object> args = readArgs(call.getArguments());
        AgentTurnContext.ApprovalGrant grant = grantFor(requireCtx(), call, args);
        if (grant == null) {
            throw requireApproval(call, "creating a generation task requires user approval");
        }
        if (!grant.approved()) {
            return AgentToolExecution.completed(AgentToolResult.builder()
                    .name(call.getName())
                    .callId(call.getCallId())
                    .output(objectMapper.writeValueAsString(Map.of(
                            "ok", false,
                            "status", "denied",
                            "error", "User declined this generation request; do not retry the same request.")))
                    .status(AgentToolExecutionStatus.COMPLETED)
                    .build());
        }
        Object rawTaskId = grant.delivery() == null ? null : grant.delivery().get("taskId");
        String taskId = rawTaskId == null ? null : String.valueOf(rawTaskId);
        if (taskId == null || taskId.isBlank()) {
            return AgentToolExecution.completed(AgentToolResult.builder()
                    .name(call.getName())
                    .callId(call.getCallId())
                    .output(objectMapper.writeValueAsString(Map.of(
                            "ok", false,
                            "status", "failed",
                            "error", "approval granted but no generation task was recorded")))
                    .status(AgentToolExecutionStatus.FAILED)
                    .build());
        }
        Object cachedResult = grant.delivery() == null ? null : grant.delivery().get("taskResult");
        if (cachedResult != null) {
            // 复用命中：任务在批准时已终态，没有 worker 会来唤醒。终态快照直接作为工具结果
            // 返回，回合按同步结果继续，不挂 ASYNC_OPERATION wait。
            return AgentToolExecution.completed(AgentToolResult.builder()
                    .name(call.getName())
                    .callId(call.getCallId())
                    .output(objectMapper.writeValueAsString(cachedResult))
                    .status(AgentToolExecutionStatus.COMPLETED)
                    .build());
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("status", "submitted");
        out.put("taskId", taskId);
        out.put("callId", call.getCallId());
        Integer episodeIndex = StudioEpisodeTaskHost.intOrNull(args.get(SerialTaskPolicy.EPISODE_INDEX_ARG));
        if (episodeIndex != null && episodeIndex >= 1) {
            StudioEpisodeTaskHost.applyFromDeclOrSkip(StudioHarnessRuntime.get(), objectMapper,
                    requireCtx().getWorkspaceId(), new StudioEpisodeTaskHost.EpisodeDecl(episodeIndex, null),
                    SerialTaskPolicy.EVENT_GEN_STARTED, null);
            out.put("episodeTaskId", SerialTaskPolicy.episodeTaskId(requireCtx().getWorkspaceId(), episodeIndex));
        }
        out.put("message", "Generation task submitted; the host delivers the terminal result asynchronously. Do not retry this call.");
        return AgentToolExecution.pending(taskId, null, objectMapper.writeValueAsString(out), null, null);
    }

    /**
     * A grant exists only on the turn that resumes an APPROVAL wait. It applies to a
     * retried call when tool name and parsed arguments both match what was decided;
     * anything else is a new proposal and suspends for its own approval.
     */
    private AgentTurnContext.ApprovalGrant grantFor(AgentTurnContext ctx, AgentToolCall call,
                                                    Map<String, Object> args) {        AgentTurnContext.ApprovalGrant grant = ctx == null ? null : ctx.getApprovalGrant();
        if (grant == null || !call.getName().equals(grant.toolName())) {
            return null;
        }
        return grant.arguments() != null && grant.arguments().equals(args) ? grant : null;
    }

    private static AgentApprovalRequiredException requireApproval(AgentToolCall call, String reason) {
        AgentPermissionRequest request = AgentPermissionRequest.builder()
                .toolCall(call)
                .build();
        return new AgentApprovalRequiredException("tool requires host approval: " + call.getName(),
                request, AgentPermissionDecision.requireApproval(reason));
    }

    private static AgentTurnContext requireCtx() {
        AgentTurnContext ctx = AgentTurnContext.get();
        if (ctx == null) {
            throw new IllegalStateException("AgentTurnContext missing");
        }
        return ctx;
    }

    private Map<String, Object> readArgs(String raw) {
        try {
            return objectMapper.readValue(raw == null ? "{}" : raw, new TypeReference<>() {
            });
        } catch (Exception ex) {
            return Map.of();
        }
    }

    private static String stringVal(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private static int asInt(Object value) {
        if (value instanceof Number n) return n.intValue();
        try {
            return value == null ? 0 : Integer.parseInt(String.valueOf(value));
        } catch (Exception ex) {
            return 0;
        }
    }

    static Tool.Function.Property prop(String type, String description) {
        Tool.Function.Property p = new Tool.Function.Property();
        p.setType(type);
        p.setDescription(description);
        if ("array".equals(type)) {
            Tool.Function.Property item = new Tool.Function.Property();
            item.setType("object");
            p.setItems(item);
        }
        return p;
    }

    static Tool tool(String name, String description, Map<String, Tool.Function.Property> properties, List<String> required) {
        Tool.Function.Parameter parameters = new Tool.Function.Parameter();
        parameters.setType("object");
        parameters.setProperties(properties);
        parameters.setRequired(required);

        Tool.Function function = new Tool.Function();
        function.setName(name);
        function.setDescription(description);
        function.setParameters(parameters);

        Tool tool = new Tool();
        tool.setType("function");
        tool.setFunction(function);
        return tool;
    }
}
