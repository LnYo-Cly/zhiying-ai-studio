package io.github.lnyocly.zhiying.trigger.mcp;

import cn.dev33.satoken.exception.SaTokenException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.cases.library.IAssetCase;
import io.github.lnyocly.zhiying.cases.studio.IProjectCase;
import io.github.lnyocly.zhiying.cases.studio.IProjectWorkspaceCase;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.cases.studio.collab.CanvasCollabCase;
import io.github.lnyocly.zhiying.cases.studio.collab.CollabOpRejectedException;
import io.modelcontextprotocol.server.McpStatelessServerFeatures.SyncToolSpecification;
import io.modelcontextprotocol.spec.McpSchema;
import io.modelcontextprotocol.spec.McpSchema.CallToolRequest;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * MCP v1 工具面（P9 Step1）：五只读 + 两受控写，全部委派既有 case 层——
 * 鉴权上下文、项目访问门槛、限额与扣费语义与 Web 完全一致，MCP 不做第二套实现。
 *
 * <ul>
 *   <li>读：project.list / workspace.get / asset.list / asset.get / generation.status</li>
 *   <li>写：canvas.createNode（经协作 op 管道 node-create，落 op_log+flush，在线会话实时可见）；
 *       generation.queue（经 agent intent 生成入口，内部走与 Web 相同的 create → 幂等/flag/模型校验）</li>
 * </ul>
 *
 * <p>参数在进入 case 前做最小校验（必填、类型、枚举值），业务校验仍由 case 层权威执行；
 * 业务失败映射为 isError + {code,message,retryable}，不穿透 HTTP 语义进 MCP 通道。
 */
@Component
public class McpToolRegistry {

    private static final Logger log = LoggerFactory.getLogger(McpToolRegistry.class);

    /** 与前端 WorkflowNode kind 词表一致（web canvas 节点类型）；已退役的
     *  start/end/comfyui/config 不再接受。 */
    private static final Set<String> NODE_KINDS = Set.of(
            "character", "scene", "director", "shot", "image", "video",
            "script", "text", "audio", "smart-clip", "frame-analysis");

    private final IProjectCase projects;
    private final IProjectWorkspaceCase workspaces;
    private final IAssetCase assets;
    private final IGenerationTaskCase generations;
    private final CanvasCollabCase collab;
    private final ProjectAccessGuard accessGuard;
    private final ObjectMapper mapper;

    public McpToolRegistry(IProjectCase projects,
                           IProjectWorkspaceCase workspaces,
                           IAssetCase assets,
                           IGenerationTaskCase generations,
                           CanvasCollabCase collab,
                           ProjectAccessGuard accessGuard,
                           ObjectMapper mapper) {
        this.projects = projects;
        this.workspaces = workspaces;
        this.assets = assets;
        this.generations = generations;
        this.collab = collab;
        this.accessGuard = accessGuard;
        this.mapper = mapper;
    }

    public List<SyncToolSpecification> specifications() {
        return List.of(
                readTool("project.list",
                        "列出当前账号拥有的项目（与 Web 项目列表同源）。",
                        schema(Map.of(), List.of()),
                        args -> McpToolViews.projectListView(projects.list())),
                readTool("workspace.get",
                        "读取项目画布工作区文档（workflow/worldbook 全量 + revision）。",
                        schema(Map.of("projectId", stringProp("项目 ID")), List.of("projectId")),
                        args -> McpToolViews.workspaceView(
                                workspaces.get(required(args, "projectId")))),
                readTool("asset.list",
                        "列出项目内资产；type/status 可选过滤（词汇同 Web 资产库）。",
                        schema(Map.of(
                                        "projectId", stringProp("项目 ID"),
                                        "type", stringProp("资产类型过滤：character|scene|reference_image|prop|costume|voice|audio|video|other"),
                                        "status", stringProp("状态过滤：active|archived")),
                                List.of("projectId")),
                        args -> McpToolViews.assetListView(assets.list(
                                required(args, "projectId"),
                                optional(args, "type"),
                                optional(args, "status")))),
                readTool("asset.get",
                        "读取单个资产详情（含文件清单与投递地址）。",
                        schema(Map.of(
                                        "projectId", stringProp("项目 ID"),
                                        "assetId", stringProp("资产 ID")),
                                List.of("projectId", "assetId")),
                        args -> McpToolViews.assetView(assets.get(
                                required(args, "projectId"),
                                required(args, "assetId")))),
                readTool("generation.status",
                        "查询生成任务当前状态与产物候选（只能看到当前账号自己的任务）。",
                        schema(Map.of("taskId", stringProp("生成任务 ID")), List.of("taskId")),
                        args -> McpToolViews.generationTaskView(
                                generations.get(required(args, "taskId")))),
                writeTool("canvas.createNode",
                        "在画布创建节点（协作 node-create op：落 op_log、广播在线会话、flush 文档；需 editor 角色）。"
                                + "节点 id 服务端生成；可选 nodeId 自带以实现幂等重试（重复将被拒绝）。",
                        schema(Map.of(
                                        "projectId", stringProp("项目 ID"),
                                        "kind", stringProp("节点类型：" + String.join("|", orderedKinds())),
                                        "nodeId", stringProp("可选：自带节点 ID（幂等重试用；重复 id 会被拒）"),
                                        "title", stringProp("节点标题，缺省取 kind"),
                                        "summary", stringProp("摘要"),
                                        "detail", stringProp("详情描述"),
                                        "position", objectProp("画布位置 {x:number,y:number}，缺省 {x:200,y:200}"),
                                        "config", objectProp("节点 config 对象（按 kind 词表）"),
                                        "content", objectProp("节点 content 对象（如 script 的 scenes/shots）")),
                                List.of("projectId", "kind")),
                        this::canvasCreateNode),
                writeTool("generation.queue",
                        "排队一个生成任务（与 Web/Agent 同一 create 语义：feature flag、模型目录校验、"
                                + "幂等键去重、按当前账号记 owner、走既有计费/结算管线；需项目 editor 角色）。"
                                + "idempotencyKey 必填：同一 key 重试返回既有任务，不会重复排队。",
                        schema(Map.of(
                                        "projectId", stringProp("项目 ID"),
                                        "prompt", stringProp("分镜画面描述文本"),
                                        "idempotencyKey", stringProp("幂等键（同一逻辑意图复用同一值）"),
                                        "model", stringProp("模型目录中的 video 模型 id，缺省按平台默认"),
                                        "aspectRatio", stringProp("画幅比例，如 16:9 / 9:16")),
                                List.of("projectId", "prompt", "idempotencyKey")),
                        this::generationQueue));
    }

    // ---- 写面 handler ----

    private Object canvasCreateNode(Map<String, Object> args) {
        String projectId = required(args, "projectId");
        String kind = required(args, "kind");
        if (!NODE_KINDS.contains(kind)) {
            throw new IllegalArgumentException("kind 不合法: " + kind + "（允许: " + String.join(", ", orderedKinds()) + "）");
        }
        String nodeId = optional(args, "nodeId");
        if (nodeId == null) {
            nodeId = "node_" + UUID.randomUUID().toString().replace("-", "");
        }

        // 服务端合成完整 WorkflowNode 形状（对齐前端 addWorkflowNode 的模板字段），
        // 客户端只需给 kind/title/detail/config/content/position。
        ObjectNode node = mapper.createObjectNode();
        node.put("id", nodeId);
        node.put("kind", kind);
        node.put("title", orDefault(optional(args, "title"), kind));
        node.put("subtitle", "");
        node.put("summary", orDefault(optional(args, "summary"), ""));
        node.put("detail", orDefault(optional(args, "detail"), ""));
        node.putArray("tags");
        node.putArray("metrics");
        node.putArray("actions");
        ObjectNode preview = node.putObject("preview");
        preview.put("kind", "stack");
        preview.putArray("assets");
        Map<String, Object> position = optionalObject(args, "position");
        ObjectNode box = node.putObject("box");
        box.put("x", number(position, "x", 200));
        box.put("y", number(position, "y", 200));
        box.put("width", 320);
        box.put("height", 160);
        node.put("status", "default");
        node.put("locked", false);
        node.set("config", valueAsTree(args.get("config")));
        if (args.get("content") != null) {
            node.set("content", valueAsTree(args.get("content")));
        }

        ObjectNode op = mapper.createObjectNode();
        op.put("op", "node-create");
        op.set("node", node);
        long seq = collab.applyServerOps(projectId, List.of(op));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("projectId", projectId);
        result.put("nodeId", nodeId);
        result.put("seq", seq);
        result.put("applied", true);
        return result;
    }

    private Object generationQueue(Map<String, Object> args) {
        String projectId = required(args, "projectId");
        String prompt = required(args, "prompt");
        String idempotencyKey = required(args, "idempotencyKey");
        accessGuard.requireAccess(projectId, ProjectAccessGuard.ROLE_EDITOR);
        // C3：generation.queue 只产视频任务，统一受项目视频开关约束。
        accessGuard.requireVideoGenerationAllowed(projectId);
        var dto = generations.createFromAgentIntent(
                projectId,
                optional(args, "model"),
                prompt,
                optional(args, "aspectRatio"),
                "mcp_" + idempotencyKey);
        return McpToolViews.generationTaskView(dto);
    }

    // ---- spec 构造与统一错误映射 ----

    private SyncToolSpecification readTool(String name, String description,
                                           McpSchema.JsonSchema inputSchema, ToolHandler handler) {
        return spec(name, description, inputSchema, handler,
                new McpSchema.ToolAnnotations(null, true, false, true, false, null));
    }

    private SyncToolSpecification writeTool(String name, String description,
                                            McpSchema.JsonSchema inputSchema, ToolHandler handler) {
        return spec(name, description, inputSchema, handler,
                new McpSchema.ToolAnnotations(null, false, false, true, false, null));
    }

    private SyncToolSpecification spec(String name, String description,
                                       McpSchema.JsonSchema inputSchema, ToolHandler handler,
                                       McpSchema.ToolAnnotations annotations) {
        McpSchema.Tool tool = McpSchema.Tool.builder()
                .name(name)
                .description(description)
                .inputSchema(inputSchema)
                .annotations(annotations)
                .build();
        return SyncToolSpecification.builder()
                .tool(tool)
                .callHandler((context, request) -> invoke(handler, request))
                .build();
    }

    private CallToolResult invoke(ToolHandler handler, CallToolRequest request) {
        Map<String, Object> args = request.arguments() == null ? Map.of() : request.arguments();
        try {
            Object payload = handler.handle(args);
            return CallToolResult.builder()
                    .structuredContent(payload)
                    .addTextContent(mapper.writeValueAsString(payload))
                    .build();
        } catch (IllegalArgumentException exception) {
            // 参数/形状校验失败在 MCP 边界即拒，不穿透到 case 层产生脏数据
            return error("invalid_params", exception.getMessage(), false);
        } catch (CollabOpRejectedException exception) {
            return error("op_rejected", exception.getMessage(), false);
        } catch (ApiProblem problem) {
            return error(problem.code(), problem.getMessage(), problem.retryable());
        } catch (SaTokenException exception) {
            return error("auth_token_invalid", "登录态无效或已过期", false);
        } catch (Exception exception) {
            log.error("mcp tool {} failed", request.name(), exception);
            return error("internal_error", "工具执行失败", true);
        }
    }

    private CallToolResult error(String code, String message, boolean retryable) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", code);
        body.put("message", message);
        body.put("retryable", retryable);
        return CallToolResult.builder()
                .isError(true)
                .structuredContent(body)
                .addTextContent(code + ": " + message)
                .build();
    }

    // ---- 参数与 schema 工具 ----

    private interface ToolHandler {
        Object handle(Map<String, Object> args);
    }

    private static String required(Map<String, Object> args, String name) {
        Object value = args.get(name);
        if (!(value instanceof String text) || text.isBlank()) {
            throw new IllegalArgumentException("缺少必填参数 " + name);
        }
        return text;
    }

    private static String optional(Map<String, Object> args, String name) {
        Object value = args.get(name);
        return value instanceof String text && !text.isBlank() ? text : null;
    }

    private static String orDefault(String value, String fallback) {
        return value == null ? fallback : value;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> optionalObject(Map<String, Object> args, String name) {
        Object value = args.get(name);
        if (value == null) {
            return Map.of();
        }
        if (!(value instanceof Map)) {
            throw new IllegalArgumentException("参数 " + name + " 必须是对象");
        }
        return (Map<String, Object>) value;
    }

    private static double number(Map<String, Object> source, String name, double fallback) {
        Object value = source.get(name);
        return value instanceof Number number ? number.doubleValue() : fallback;
    }

    private com.fasterxml.jackson.databind.JsonNode valueAsTree(Object value) {
        return value == null ? mapper.createObjectNode() : mapper.valueToTree(value);
    }

    private static List<String> orderedKinds() {
        return NODE_KINDS.stream().sorted().toList();
    }

    private static McpSchema.JsonSchema schema(Map<String, Object> properties, List<String> required) {
        return new McpSchema.JsonSchema("object", properties, required, false, null, null);
    }

    private static Map<String, Object> stringProp(String description) {
        Map<String, Object> prop = new LinkedHashMap<>();
        prop.put("type", "string");
        prop.put("description", description);
        return prop;
    }

    private static Map<String, Object> objectProp(String description) {
        Map<String, Object> prop = new LinkedHashMap<>();
        prop.put("type", "object");
        prop.put("description", description);
        return prop;
    }
}
