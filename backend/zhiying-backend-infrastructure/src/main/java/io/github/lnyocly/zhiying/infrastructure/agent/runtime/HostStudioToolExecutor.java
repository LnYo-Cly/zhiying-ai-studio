package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.agent.tool.ToolExecutor;
import io.github.lnyocly.ai4j.platform.openai.tool.Tool;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Project-local Root Agent tools:
 * - ask_user (AskUserQuestion-style host pause)
 * - workspace_get_summary / workspace_propose_ops (canvas co-pilot)
 * - list_models / request_generation (modality catalog + generation intent)
 */
public class HostStudioToolExecutor implements ToolExecutor {

    public static final String ASK_USER = "ask_user";
    public static final String WORKSPACE_GET_SUMMARY = "workspace_get_summary";
    public static final String WORKSPACE_PROPOSE_OPS = "workspace_propose_ops";
    public static final String LIST_MODELS = "list_models";
    public static final String REQUEST_GENERATION = "request_generation";

    /** Batch kind marking a request_generation intent (host executes it; not a canvas op). */
    public static final String GENERATION_INTENT_KIND = "generation_intent";

    private final ObjectMapper objectMapper;
    private final HostAskUserToolExecutor askUserToolExecutor;

    public HostStudioToolExecutor(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.askUserToolExecutor = new HostAskUserToolExecutor(objectMapper);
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
                        "ops", prop("array", "Array of op objects. kind is one of: add-node {nodeKind, title?, detail?, config?}; "
                                + "update-node {nodeId, title?, detail?, config?}; delete-node {nodeId}; "
                                + "connect-nodes {sourceNodeId, targetNodeId, edgeKind?}; select-nodes {nodeIds[] or nodeId}.")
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
                        "modelId", prop("string", "Catalog model id such as seedance-2.0 or gpt-image-2"),
                        "prompt", prop("string", "Generation prompt"),
                        "aspectRatio", prop("string", "Optional aspect ratio e.g. 9:16")
                ),
                List.of("modality", "modelId", "prompt")));
        return tools;
    }

    @Override
    public String execute(AgentToolCall call) throws Exception {
        if (call == null || call.getName() == null) {
            throw new IllegalArgumentException("tool call required");
        }
        return switch (call.getName()) {
            case ASK_USER -> askUserToolExecutor.execute(call);
            case WORKSPACE_GET_SUMMARY -> workspaceGetSummary();
            case WORKSPACE_PROPOSE_OPS -> workspaceProposeOps(call);
            case LIST_MODELS -> listModels(call);
            case REQUEST_GENERATION -> requestGeneration(call);
            default -> throw new IllegalArgumentException("unsupported tool: " + call.getName());
        };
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
        Map<String, Object> args = readArgs(call.getArguments());
        String summary = stringVal(args.get("summary"));
        Object ops = args.get("ops");
        if (!(ops instanceof List<?> list) || list.isEmpty()) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false,
                    "error", "ops array is required and must not be empty"
            ));
        }
        String previewId = "prev_" + UUID.randomUUID().toString().replace("-", "");
        Map<String, Object> batch = new LinkedHashMap<>();
        batch.put("previewId", previewId);
        batch.put("summary", summary == null ? "Proposed canvas updates" : summary);
        batch.put("ops", ops);
        batch.put("status", "pending_host_apply");
        ctx.addProposedOps(batch);
        return objectMapper.writeValueAsString(Map.of(
                "ok", true,
                "previewId", previewId,
                "status", "pending_host_apply",
                "message", "Ops recorded for host preview/apply. Do not claim they are applied yet."
        ));
    }

    private String listModels(AgentToolCall call) throws Exception {
        Map<String, Object> args = readArgs(call.getArguments());
        String modality = stringVal(args.get("modality"));
        // Lightweight static view; authoritative list remains HTTP /studio/models.
        List<Map<String, Object>> items = new ArrayList<>();
        items.add(Map.of("id", "minimax-m3", "modality", "chat", "protocol", "anthropic_messages"));
        items.add(Map.of("id", "minimax-2.7", "modality", "chat", "protocol", "anthropic_messages"));
        items.add(Map.of("id", "glm-5.1", "modality", "chat", "protocol", "anthropic_messages"));
        items.add(Map.of("id", "glm-4.7", "modality", "chat", "protocol", "anthropic_messages"));
        items.add(Map.of("id", "seedance-2.0", "modality", "video", "protocol", "provider_native", "enabled", true));
        items.add(Map.of("id", "gpt-image-2", "modality", "image", "protocol", "provider_native", "enabled", false));
        items.add(Map.of("id", "nano-banana", "modality", "image", "protocol", "provider_native", "enabled", false));
        if (modality != null && !modality.isBlank()) {
            String m = modality.toLowerCase();
            items = items.stream().filter(it -> m.equals(String.valueOf(it.get("modality")))).toList();
        }
        return objectMapper.writeValueAsString(Map.of("models", items));
    }

    private String requestGeneration(AgentToolCall call) throws Exception {
        Map<String, Object> args = readArgs(call.getArguments());
        String modality = stringVal(args.get("modality"));
        String modelId = stringVal(args.get("modelId"));
        String prompt = stringVal(args.get("prompt"));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("status", "accepted_intent");
        out.put("modality", modality);
        out.put("modelId", modelId);
        out.put("prompt", prompt);
        out.put("aspectRatio", stringVal(args.get("aspectRatio")));
        out.put("next", "Host should create /api/v1/generation-tasks after credit/permission confirmation.");
        out.put("note", "Image models may be disabled until provider keys are configured; video uses M1 adapter contract.");
        AgentTurnContext ctx = AgentTurnContext.get();
        if (ctx != null) {
            ctx.addProposedOps(Map.of(
                    "kind", GENERATION_INTENT_KIND,
                    "previewId", "gen_" + UUID.randomUUID().toString().replace("-", ""),
                    "payload", out
            ));
        }
        return objectMapper.writeValueAsString(out);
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

    private static Tool.Function.Property prop(String type, String description) {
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

    private static Tool tool(String name, String description, Map<String, Tool.Function.Property> properties, List<String> required) {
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
