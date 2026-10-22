package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.WorkspaceDocumentPort;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor.prop;
import static io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor.tool;

/**
 * 服务端画布读工具：读项目的权威文档（{@link WorkspaceDocumentPort}），不信任前端快照里的正文。
 * 未保存画布（无项目）或无权访问时，canvas_get_state 回退到本轮前端快照，正文类读工具直接报不可用。
 */
final class HostCanvasReadTools {

    static final int MAX_NODES = 200;
    static final int MAX_EDGES = 400;
    static final int TEXT_PAGE = 8_000;
    static final int SHOT_PAGE = 40;
    /** 正文字段按 kind 的常见落点依次取第一个非空值。 */
    private static final List<String> TEXT_FIELDS = List.of("body", "text", "prompt", "markdown");

    private final ObjectMapper objectMapper;
    private final WorkspaceDocumentPort documents;

    HostCanvasReadTools(ObjectMapper objectMapper, WorkspaceDocumentPort documents) {
        this.objectMapper = objectMapper;
        this.documents = documents;
    }

    static List<Object> toolSpecs() {
        return List.of(
                tool(StudioTool.CANVAS_GET_STATE.toolName,
                        "Read the current canvas from the server: nodes (id, kind, title, status), edges, worldbook size "
                                + "and the user's selected node. Includes edits other windows made this turn.",
                        Map.of(), List.of()),
                tool(StudioTool.CANVAS_READ_TEXT.toolName,
                        "Read the full text of one node (text body, prompt, audio script or markdown) in pages of "
                                + TEXT_PAGE + " characters. Follow nextOffset until it is null.",
                        Map.of("nodeId", prop("string", "Node id from canvas_get_state"),
                                "offset", prop("integer", "Character offset, default 0")),
                        List.of("nodeId")),
                tool(StudioTool.CANVAS_READ_STORYBOARD.toolName,
                        "Read the shots of a script/storyboard node as a flat list (scene heading attached to each shot), "
                                + "up to " + SHOT_PAGE + " per page. Follow nextShot until it is null.",
                        Map.of("nodeId", prop("string", "Script node id"),
                                "fromShot", prop("integer", "Index of the first shot to return, default 0"),
                                "limit", prop("integer", "Shots per page, 1-" + SHOT_PAGE)),
                        List.of("nodeId")));
    }

    Map<String, Object> getState(AgentTurnContext ctx) throws Exception {
        Optional<JsonNode> doc = document(ctx);
        Map<String, Object> snap = ctx.getWorkspaceSnapshot();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("workspaceId", ctx.getWorkspaceId());
        out.put("selectedNodeId", snap.get("selectedNodeId"));
        if (doc.isEmpty()) {
            out.put("source", "client_snapshot");
            out.put("title", snap.getOrDefault("title", ""));
            out.put("nodeCount", snap.getOrDefault("nodeCount", 0));
            out.put("edgeCount", snap.getOrDefault("edgeCount", 0));
            out.put("nodes", snap.getOrDefault("nodes", List.of()));
            out.put("note", "Canvas is not saved to a project the user can access; this is the partial snapshot "
                    + "the browser attached. canvas_read_text/canvas_read_storyboard are unavailable.");
            return out;
        }
        JsonNode workflow = doc.get().path("workflow");
        JsonNode nodes = workflow.path("nodes");
        JsonNode edges = workflow.path("edges");
        List<Map<String, Object>> nodeRows = new ArrayList<>();
        for (int i = 0; i < Math.min(nodes.size(), MAX_NODES); i++) {
            JsonNode node = nodes.get(i);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", node.path("id").asText());
            row.put("kind", node.path("kind").asText());
            row.put("title", node.path("title").asText());
            row.put("status", node.path("status").asText());
            nodeRows.add(row);
        }
        List<Map<String, Object>> edgeRows = new ArrayList<>();
        for (int i = 0; i < Math.min(edges.size(), MAX_EDGES); i++) {
            JsonNode edge = edges.get(i);
            edgeRows.add(Map.of(
                    "source", edge.path("source").path("nodeId").asText(),
                    "target", edge.path("target").path("nodeId").asText(),
                    "kind", edge.path("kind").asText()));
        }
        out.put("source", "server");
        out.put("title", workflow.path("title").asText());
        out.put("prompt", workflow.path("prompt").asText());
        out.put("nodeCount", nodes.size());
        out.put("edgeCount", edges.size());
        out.put("nodes", nodeRows);
        out.put("edges", edgeRows);
        out.put("worldbookEntryCount", doc.get().path("worldbook").path("entries").size());
        if (nodes.size() > MAX_NODES || edges.size() > MAX_EDGES) {
            out.put("truncated", true);
        }
        return out;
    }

    Map<String, Object> readText(AgentTurnContext ctx, Map<String, Object> args) throws Exception {
        Optional<JsonNode> node = findNode(ctx, args);
        if (node.isEmpty()) {
            return unavailable(args);
        }
        JsonNode content = node.get().path("content");
        String field = TEXT_FIELDS.stream().filter(name -> !content.path(name).asText().isEmpty()).findFirst().orElse(null);
        String text = field == null ? node.get().path("detail").asText() : content.path(field).asText();
        int offset = Math.max(0, Math.min(intArg(args.get("offset"), 0), text.length()));
        int end = Math.min(text.length(), offset + TEXT_PAGE);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("nodeId", node.get().path("id").asText());
        out.put("kind", node.get().path("kind").asText());
        out.put("title", node.get().path("title").asText());
        out.put("field", field == null ? "detail" : field);
        out.put("total", text.length());
        out.put("offset", offset);
        out.put("text", text.substring(offset, end));
        out.put("nextOffset", end < text.length() ? end : null);
        return out;
    }

    Map<String, Object> readStoryboard(AgentTurnContext ctx, Map<String, Object> args) throws Exception {
        Optional<JsonNode> node = findNode(ctx, args);
        if (node.isEmpty()) {
            return unavailable(args);
        }
        JsonNode content = node.get().path("content");
        if (!"script".equals(content.path("kind").asText())) {
            return Map.of("ok", false, "error", "node is not a script/storyboard node: " + args.get("nodeId"));
        }
        List<Map<String, Object>> shots = new ArrayList<>();
        if (content.path("scenes").isArray()) {
            for (JsonNode scene : content.path("scenes")) {
                for (JsonNode shot : scene.path("shots")) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("sceneHeading", scene.path("heading").asText());
                    row.put("shot", objectMapper.convertValue(shot, Object.class));
                    shots.add(row);
                }
            }
        } else {
            for (JsonNode shot : content.path("shots")) {
                shots.add(Map.of("shot", objectMapper.convertValue(shot, Object.class)));
            }
        }
        int from = Math.max(0, Math.min(intArg(args.get("fromShot"), 0), shots.size()));
        int limit = Math.max(1, Math.min(intArg(args.get("limit"), SHOT_PAGE), SHOT_PAGE));
        int end = Math.min(shots.size(), from + limit);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("nodeId", node.get().path("id").asText());
        out.put("title", node.get().path("title").asText());
        out.put("aspectRatio", content.path("aspectRatio").asText(null));
        out.put("totalShots", shots.size());
        out.put("fromShot", from);
        out.put("shots", shots.subList(from, end));
        out.put("nextShot", end < shots.size() ? end : null);
        return out;
    }

    private Optional<JsonNode> document(AgentTurnContext ctx) throws Exception {
        if (documents == null) {
            return Optional.empty();
        }
        Optional<String> json = documents.readDocument(ctx.getWorkspaceId(), ctx.getUserId());
        return json.isEmpty() ? Optional.empty() : Optional.of(objectMapper.readTree(json.get()));
    }

    private Optional<JsonNode> findNode(AgentTurnContext ctx, Map<String, Object> args) throws Exception {
        Object nodeId = args.get("nodeId");
        Optional<JsonNode> doc = document(ctx);
        if (nodeId == null || doc.isEmpty()) {
            return Optional.empty();
        }
        for (JsonNode node : doc.get().path("workflow").path("nodes")) {
            if (String.valueOf(nodeId).equals(node.path("id").asText())) {
                return Optional.of(node);
            }
        }
        return Optional.empty();
    }

    private static Map<String, Object> unavailable(Map<String, Object> args) {
        return Map.of("ok", false, "error", "node not found on the saved canvas: " + args.get("nodeId")
                + " (the canvas may be unsaved; use canvas_get_state to list node ids)");
    }

    private static int intArg(Object value, int fallback) {
        if (value instanceof Number number) {
            return number.intValue();
        }
        try {
            return value == null ? fallback : Integer.parseInt(String.valueOf(value).trim());
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }
}
