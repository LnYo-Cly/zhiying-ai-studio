package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * 协作 op 应用器（P1）：把单个 op 应用到 workspace 文档（root = {schemaVersion, workflow, worldbook}）。
 * 就地应用（房间内存权威态）、逐 op 输入校验；客户端与服务端跑同一套规则保证收敛。
 *
 * <p>寻址规则（协作设计的核心约束）：
 * <ul>
 *   <li>prop-patch 的 pointer 是<b>节点内</b>相对路径（RFC 6901 子集）。</li>
 *   <li>pointer 段形如 {@code id:xxx}：当前值是数组时按元素 {@code id} 字段匹配——分镜卡的
 *       {@code scenes[].shots[]} 在并发增删下下标不稳定，id 才是稳定地址。</li>
 *   <li>数字下标仅允许 {@code -}（数组末位追加）。</li>
 *   <li>{@code replace-workspace} 被显式拒绝：它是 Agent 大改写/导入的整文档替换，
 *       经广播会盖掉人类并发编辑——那条路必须先在服务端拆成增量 ops。</li>
 * </ul>
 */
public final class CollabOpApplier {

    private CollabOpApplier() {
    }

    /**
     * 只读校验（P1-5 性能：O(op) 替代 deepCopy 预演的 O(doc)）。
     * 全部通过后 apply 不会再抛（确定性）；房间据此免拷贝安全应用。
     */
    public static void validate(ObjectNode document, JsonNode op, int opIndex) {
        String type = op.path("op").asText("");
        switch (type) {
            case "node-create" -> {
                JsonNode node = op.path("node");
                String nodeId = node.path("id").asText("");
                if (nodeId.isBlank() || !node.isObject()) {
                    throw new CollabOpRejectedException(opIndex, "node-create 缺少合法 node.id");
                }
                JsonNode existing = findById(workflowNodes(document), nodeId);
                if (existing != null && !JsonContent.equalsIgnoringTimestamps(existing, node)) {
                    throw new CollabOpRejectedException(opIndex, "节点已存在: " + nodeId + "（修改请用 prop-patch）");
                }
            }
            case "node-delete" -> { /* 存在性幂等，无需校验 */ }
            case "prop-patch" -> {
                String nodeId = requiredText(op, "nodeId");
                JsonNode pointer = op.path("pointer");
                if (!pointer.isTextual() || pointer.asText().isBlank()) {
                    throw new CollabOpRejectedException(opIndex, "prop-patch 缺少 pointer");
                }
                JsonNode node = findById(workflowNodes(document), nodeId);
                if (node == null || !node.isObject()) {
                    throw new CollabOpRejectedException(opIndex, "prop-patch 目标节点不存在: " + nodeId);
                }
                if (node.path("locked").asBoolean(false) && !"/locked".equals(pointer.asText())) {
                    throw new CollabOpRejectedException(opIndex, "节点已锁定: " + nodeId);
                }
                navigateForValidate(node, pointer.asText(), opIndex);
            }
            default -> apply(document, op, opIndex); // 其余类型校验成本低，复用 apply 的校验段（均为存在性检查）
        }
    }

    /** 只走 pointer 路径确认可达（末段容器存在），不构造新值。 */
    private static void navigateForValidate(JsonNode root, String pointer, int opIndex) {
        String[] segments = splitPointer(pointer);
        if (segments.length == 0) {
            throw new CollabOpRejectedException(opIndex, "pointer 不能为空");
        }
        JsonNode current = root;
        for (int i = 0; i < segments.length - 1; i++) {
            current = childOf(current, segments[i], opIndex);
            if (current == null) {
                throw new CollabOpRejectedException(opIndex, "pointer 中段不存在: " + segments[i]);
            }
        }
    }

    /** 就地应用并返回同一文档；非法 op 抛 {@link CollabOpRejectedException}。 */
    public static ObjectNode apply(ObjectNode document, JsonNode op, int opIndex) {
        String type = op.path("op").asText("");
        switch (type) {
            case "node-create" -> applyNodeCreate(document, op, opIndex);
            case "node-delete" -> applyNodeDelete(document, op);
            case "prop-patch" -> applyPropPatch(document, op, opIndex);
            case "edge-upsert" -> applyEdgeUpsert(document, op);
            case "edge-delete" -> applyById(document, op, "edgeId", "workflow", "edges");
            case "group-upsert" -> applyById(document, op, "group", "workflow", "groups");
            case "group-delete" -> applyGroupDelete(document, op);
            case "worldbook-upsert" -> applyById(document, op, "entry", "worldbook", "entries");
            case "doc-patch" -> applyDocPatch(document, op, opIndex);
            case "worldbook-delete" -> applyWorldbookDelete(document, op);
            default -> throw new CollabOpRejectedException(opIndex,
                    "不支持的协作操作类型: " + type + "（replace-workspace 必须先在服务端拆分为增量 ops）");
        }
        return document;
    }

    private static void applyNodeCreate(ObjectNode document, JsonNode op, int opIndex) {
        JsonNode node = op.path("node");
        String nodeId = node.path("id").asText("");
        if (nodeId.isBlank() || !node.isObject()) {
            throw new CollabOpRejectedException(opIndex, "node-create 缺少合法 node.id");
        }
        ArrayNode nodes = workflowNodes(document);
        JsonNode existing = findById(nodes, nodeId);
        if (existing != null) {
            if (JsonContent.equalsIgnoringTimestamps(existing, node)) {
                return; // 重放幂等：同内容创建不重复插入
            }
            throw new CollabOpRejectedException(opIndex, "节点已存在: " + nodeId + "（修改请用 prop-patch）");
        }
        nodes.add(node.deepCopy());
    }

    private static void applyNodeDelete(ObjectNode document, JsonNode op) {
        String nodeId = requiredText(op, "nodeId");
        JsonNode existing = findById(workflowNodes(document), nodeId);
        if (existing != null && existing.path("locked").asBoolean(false)) {
            return; // 锁定节点删除静默忽略（与前端本地拦截同语义）
        }
        ArrayNode nodes = workflowNodes(document);
        if (removeById(nodes, nodeId) == null) {
            return; // 幂等：并发双删时第二次无操作
        }
        // 服务端级联：清理引用该节点的边（与前端 workspace-ops 的删除语义一致）
        ArrayNode edges = workflow(document).withArray("edges");
        List<JsonNode> keep = new ArrayList<>();
        for (JsonNode edge : edges) {
            String source = edge.path("source").path("nodeId").asText("");
            String target = edge.path("target").path("nodeId").asText("");
            if (!nodeId.equals(source) && !nodeId.equals(target)) {
                keep.add(edge);
            }
        }
        if (keep.size() != edges.size()) {
            ArrayNode replacement = edges.arrayNode();
            keep.forEach(replacement::add);
            workflow(document).set("edges", replacement);
        }
    }

    private static void applyPropPatch(ObjectNode document, JsonNode op, int opIndex) {
        String nodeId = requiredText(op, "nodeId");
        JsonNode pointer = op.path("pointer");
        if (!pointer.isTextual() || pointer.asText().isBlank()) {
            throw new CollabOpRejectedException(opIndex, "prop-patch 缺少 pointer");
        }
        JsonNode node = findById(workflowNodes(document), nodeId);
        if (node == null || !node.isObject()) {
            throw new CollabOpRejectedException(opIndex, "prop-patch 目标节点不存在: " + nodeId);
        }
        if (node.path("locked").asBoolean(false) && !"/locked".equals(op.path("pointer").asText())) {
            throw new CollabOpRejectedException(opIndex, "节点已锁定: " + nodeId);
        }
        // 字段级 LWW：末段定位成功后直接 set（后到服务器者胜，无时间戳——服务器定序）
        navigateForSet((ObjectNode) node, pointer.asText(), op.path("value"), opIndex);
    }

    private static void applyEdgeUpsert(ObjectNode document, JsonNode op) {
        JsonNode edge = op.path("edge");
        String edgeId = edge.path("id").asText("");
        if (edgeId.isBlank() || !edge.isObject()) {
            return;
        }
        String source = edge.path("source").path("nodeId").asText("");
        String target = edge.path("target").path("nodeId").asText("");
        if (findById(workflowNodes(document), source) == null
                || findById(workflowNodes(document), target) == null) {
            return; // 引用悬空：忽略（节点 op 可能还在同一批的后面）
        }
        upsertById((ArrayNode) workflow(document).withArray("edges"), edge.deepCopy());
    }

    /** 文档级字段（workflow.title 等根 meta）：白名单限定，防止 pointer 逃逸改 nodes/edges 本体。 */
    private static void applyDocPatch(ObjectNode document, JsonNode op, int opIndex) {
        String field = op.path("field").asText("");
        if (!"title".equals(field) && !"prompt".equals(field)) {
            throw new CollabOpRejectedException(opIndex, "doc-patch 仅支持 title/prompt: " + field);
        }
        JsonNode value = op.path("value");
        if (!value.isTextual()) {
            throw new CollabOpRejectedException(opIndex, "doc-patch 值必须是文本");
        }
        workflow(document).set(field, value);
    }

    private static void applyGroupDelete(ObjectNode document, JsonNode op) {
        JsonNode groups = document.path("workflow").path("groups");
        if (groups instanceof ArrayNode array) {
            removeById(array, op.path("groupId").asText(""));
        }
    }

    private static void applyWorldbookDelete(ObjectNode document, JsonNode op) {
        JsonNode entries = document.path("worldbook").path("entries");
        if (entries instanceof ArrayNode array) {
            removeById(array, op.path("entryId").asText(""));
        }
    }

    private static void applyById(ObjectNode document, JsonNode op, String payloadField,
                                  String documentKey, String arrayField) {
        JsonNode payload = op.path(payloadField);
        String id = payload.path("id").asText("");
        if (id.isBlank() || !payload.isObject()) {
            return;
        }
        JsonNode container = document.path(documentKey);
        if (container.isMissingNode()) {
            return;
        }
        upsertById(((ObjectNode) container).withArray(arrayField), payload.deepCopy());
    }

    // ---- pointer 导航 ----

    /** 沿 pointer 走到末段的父容器并 set value；中间段缺失/类型不符即拒绝。 */
    private static void navigateForSet(ObjectNode root, String pointer, JsonNode value, int opIndex) {
        String[] segments = splitPointer(pointer);
        if (segments.length == 0) {
            throw new CollabOpRejectedException(opIndex, "pointer 不能为空");
        }
        JsonNode current = root;
        for (int i = 0; i < segments.length - 1; i++) {
            current = childOf(current, segments[i], opIndex);
            if (current == null) {
                throw new CollabOpRejectedException(opIndex, "pointer 中段不存在: " + segments[i]);
            }
        }
        String last = segments[segments.length - 1];
        if (current instanceof ArrayNode array) {
            if ("-".equals(last)) {
                array.add(value);
                return;
            }
            throw new CollabOpRejectedException(opIndex, "数组只能用 id: 段寻址或 - 追加: " + last);
        }
        if (current instanceof ObjectNode object) {
            object.set(last, value);
            return;
        }
        throw new CollabOpRejectedException(opIndex, "pointer 末段父级不是容器: " + last);
    }

    private static JsonNode childOf(JsonNode current, String segment, int opIndex) {
        if ("-".equals(segment)) {
            return null;
        }
        if (segment.startsWith("id:")) {
            String id = segment.substring("id:".length());
            if (current instanceof ArrayNode array) {
                return findById(array, id);
            }
            return null;
        }
        if (current instanceof ArrayNode) {
            return null; // 数字下标禁用（并发增删下不稳定），只能 id: 寻址
        }
        return current.path(segment);
    }

    private static String[] splitPointer(String pointer) {
        if (!pointer.startsWith("/")) {
            return new String[0];
        }
        List<String> parts = new ArrayList<>();
        for (String raw : pointer.substring(1).split("/", -1)) {
            parts.add(raw.replace("~1", "/").replace("~0", "~"));
        }
        return parts.toArray(new String[0]);
    }

    // ---- 通用工具 ----

    private static ObjectNode workflow(ObjectNode document) {
        JsonNode workflow = document.path("workflow");
        return workflow.isObject() ? (ObjectNode) workflow : document.putObject("workflow");
    }

    private static ArrayNode workflowNodes(ObjectNode document) {
        return workflow(document).withArray("nodes");
    }

    private static JsonNode findById(ArrayNode array, String id) {
        if (array == null) {
            return null;
        }
        for (JsonNode item : array) {
            if (id.equals(item.path("id").asText(""))) {
                return item;
            }
        }
        return null;
    }

    private static JsonNode removeById(ArrayNode array, String id) {
        if (array == null) {
            return null;
        }
        Iterator<JsonNode> iterator = array.iterator();
        while (iterator.hasNext()) {
            JsonNode item = iterator.next();
            if (id.equals(item.path("id").asText(""))) {
                iterator.remove();
                return item;
            }
        }
        return null;
    }

    private static void upsertById(ArrayNode array, JsonNode payload) {
        String id = payload.path("id").asText("");
        for (int i = 0; i < array.size(); i++) {
            if (id.equals(array.get(i).path("id").asText(""))) {
                array.set(i, payload);
                return;
            }
        }
        array.add(payload);
    }

    private static String requiredText(JsonNode op, String field) {
        String value = op.path(field).asText("");
        return value;
    }
}
