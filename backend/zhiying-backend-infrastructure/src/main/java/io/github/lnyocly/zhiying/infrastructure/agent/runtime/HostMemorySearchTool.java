package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.platform.openai.tool.Tool;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ProjectMemorySettingsRepository;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * {@code memory_search}（Y3-PR3 / G6，设计 §4.4）：检索本项目已沉淀的跨会话记忆。
 *
 * <p>安全面全部在服务端：
 * <ul>
 *   <li><b>租户边界不进模型入参</b>：schema 里没有 projectId，项目从
 *       {@link AgentTurnContext} 的回合上下文取——模型即使伪造 {@code projectId} 也会被忽略。</li>
 *   <li><b>成员校验</b>：复用 {@code ProjectAccessGuard} 的判定源（{@code ProjectRepository.findRole}，
 *       即 {@code v_project_access} 视图）；非成员得到 {@code project_forbidden}，不泄露项目是否存在。</li>
 *   <li><b>只读</b>：没有写入分支（裁决 #14 不加 {@code memory_record}）。</li>
 *   <li><b>项目关闭记忆</b>：返回空结果，与「没记过」同一形态。</li>
 * </ul>
 */
final class HostMemorySearchTool {

    static final String NAME = StudioTool.MEMORY_SEARCH.toolName;
    static final int DEFAULT_LIMIT = 5;
    static final int MAX_LIMIT = 10;

    private static final List<String> KINDS =
            List.of("character", "scene", "style", "decision", "preference", "fact");

    private final ObjectMapper json;
    private final AgentProjectMemoryRepository memories;
    private final ProjectRepository projects;
    private final ProjectMemorySettingsRepository settings;

    HostMemorySearchTool(ObjectMapper json, AgentProjectMemoryRepository memories, ProjectRepository projects,
                         ProjectMemorySettingsRepository settings) {
        this.json = json;
        this.memories = memories;
        this.projects = projects;
        this.settings = settings;
    }

    static Tool toolSpec() {
        // ai4j 的 Tool.Function.Property 只有 type/description/enum/items/nullable，没有
        // minimum/maximum/default：范围写进描述，真正的夹取在服务端（limit(...)）做。
        Tool.Function.Property kind = new Tool.Function.Property();
        kind.setType("string");
        kind.setDescription("可选，限定类别");
        kind.setEnumValues(new ArrayList<>(KINDS));

        Tool.Function.Property limit = new Tool.Function.Property();
        limit.setType("integer");
        limit.setDescription("返回条数，1-10，默认 5");

        Map<String, Tool.Function.Property> properties = new LinkedHashMap<>();
        properties.put("query", HostStudioToolExecutor.prop("string", "检索词，用项目里的原词（角色名、风格名）"));
        properties.put("kind", kind);
        properties.put("limit", limit);

        return HostStudioToolExecutor.tool(NAME,
                "检索本项目已沉淀的跨会话记忆（角色设定、风格决定、历史决策）。"
                        + "输入查询词，返回最相关的若干条记忆。只在需要回忆「之前定过什么」时调用。",
                properties, List.of("query"));
    }

    /** 工具入口：任何拒绝都以空列表 + error 返回，不抛异常打断回合。 */
    String execute(AgentTurnContext ctx, Map<String, Object> args) throws Exception {
        String projectId = ctx == null ? null : ctx.getProjectId();
        if (projectId == null || projectId.isBlank()) {
            return empty();
        }
        if (projects.findRole(projectId, ctx.getUserId()) == null) {
            return denied();
        }
        if (!settings.isEnabled(projectId)) {
            return empty();
        }
        String query = string(args.get("query"));
        if (query == null || query.isBlank()) {
            return empty();
        }
        String kind = string(args.get("kind"));
        if (kind != null && !KINDS.contains(kind)) {
            return empty();
        }
        List<AgentProjectMemoryEntity> found =
                memories.search(projectId, kind, query.trim(), limit(args.get("limit")));
        List<Map<String, Object>> items = new ArrayList<>();
        for (AgentProjectMemoryEntity memory : found) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", memory.getId());
            item.put("kind", memory.getKind());
            item.put("text", memory.getText());
            item.put("updatedAt", memory.getUpdatedAt());
            item.put("score", memory.getScore());
            items.add(item);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("total", items.size());
        return json.writeValueAsString(out);
    }

    /** 成员判定与 {@code ProjectAccessGuard.requireAccess(projectId, viewer)} 同源：角色为 null 即不可见。 */
    private String empty() {
        return "{\"items\":[],\"total\":0}";
    }

    private String denied() throws Exception {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", List.of());
        out.put("total", 0);
        out.put("error", "project_forbidden");
        return json.writeValueAsString(out);
    }

    /** limit 上限：schema 声明了 1-10，模型仍可能传更大值，服务端必须再夹一次。 */
    private static int limit(Object raw) {
        if (!(raw instanceof Number number)) {
            return DEFAULT_LIMIT;
        }
        int value = number.intValue();
        if (value < 1) {
            return 1;
        }
        return Math.min(value, MAX_LIMIT);
    }

    private static String string(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
