package io.github.lnyocly.zhiying.trigger.mcp;

import cn.dev33.satoken.exception.SaTokenException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetListResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceResponseDTO;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.cases.library.IAssetCase;
import io.github.lnyocly.zhiying.cases.studio.IProjectCase;
import io.github.lnyocly.zhiying.cases.studio.IProjectWorkspaceCase;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.cases.studio.collab.CanvasCollabCase;
import io.modelcontextprotocol.spec.McpSchema.CallToolRequest;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * MCP 工具面单测（P9）：分发/参数校验/业务错误映射/写面委派——
 * 不打真实 HTTP；Sa-Token 鉴权拒绝由 8081 冒烟（无 token → 401）覆盖。
 */
class McpToolRegistryTest {

    // 与运行时注入的 Spring ObjectMapper 一致：需要 JavaTimeModule 才能序列化 Instant
    private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
    private final IProjectCase projects = mock(IProjectCase.class);
    private final IProjectWorkspaceCase workspaces = mock(IProjectWorkspaceCase.class);
    private final IAssetCase assets = mock(IAssetCase.class);
    private final IGenerationTaskCase generations = mock(IGenerationTaskCase.class);
    private final CanvasCollabCase collab = mock(CanvasCollabCase.class);
    private final ProjectAccessGuard accessGuard = mock(ProjectAccessGuard.class);
    private final McpToolRegistry registry = new McpToolRegistry(
            projects, workspaces, assets, generations, collab, accessGuard, mapper);

    @Test
    void specificationsExposeExactlyTheSevenV1Tools() {
        Set<String> names = registry.specifications().stream()
                .map(spec -> spec.tool().name())
                .collect(Collectors.toSet());
        assertEquals(Set.of("project.list", "workspace.get", "asset.list", "asset.get",
                "generation.status", "canvas.createNode", "generation.queue"), names);
    }

    @Test
    void projectListDelegatesToCaseAndWhitelistsFields() {
        when(projects.list()).thenReturn(new ProjectListResponseDTO("project-list.v1", List.of(
                new ProjectResponseDTO("project.v1", "prj_1", "标题", "desc", "active",
                        Instant.parse("2026-09-26T00:00:00Z"), Instant.parse("2026-09-26T00:00:00Z")))));

        CallToolResult result = call("project.list", Map.of());

        assertFalse(Boolean.TRUE.equals(result.isError()));
        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) result.structuredContent();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items = (List<Map<String, Object>>) payload.get("projects");
        assertEquals(1, items.size());
        assertEquals("prj_1", items.get(0).get("projectId"));
        assertFalse(items.get(0).containsKey("schemaVersion"), "白名单不透出 schemaVersion");
    }

    @Test
    void workspaceGetRequiresProjectId() {
        CallToolResult result = call("workspace.get", Map.of());
        assertTrue(Boolean.TRUE.equals(result.isError()));
        assertEquals("invalid_params", errorCode(result));
        verify(workspaces, never()).get(anyString());
    }

    @Test
    void foreignProjectReadSurfacesAsProblemCode() {
        when(assets.get("prj_other", "ast_1")).thenThrow(
                new ApiProblem(HttpStatus.NOT_FOUND, "project_not_found", "项目不存在或无权访问", false));

        CallToolResult result = call("asset.get", Map.of("projectId", "prj_other", "assetId", "ast_1"));

        assertTrue(Boolean.TRUE.equals(result.isError()));
        assertEquals("project_not_found", errorCode(result));
    }

    @Test
    void workspaceGetReturnsDocumentWhitelist() {
        var workflow = mapper.createObjectNode().putArray("nodes");
        var worldbook = mapper.createObjectNode().putArray("entries");
        when(workspaces.get("prj_1")).thenReturn(new ProjectWorkspaceResponseDTO(
                "workspace.v1", "prj_1", 12L, workflow, worldbook, Instant.parse("2026-09-26T00:00:00Z")));

        CallToolResult result = call("workspace.get", Map.of("projectId", "prj_1"));

        assertFalse(Boolean.TRUE.equals(result.isError()));
        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) result.structuredContent();
        assertEquals(12L, payload.get("revision"));
        assertTrue(payload.containsKey("workflow") && payload.containsKey("worldbook"));
    }

    @Test
    void createNodeBuildsServerSideNodeAndDelegatesToCollabPipeline() {
        when(collab.applyServerOps(eq("prj_1"), any())).thenReturn(9L);

        CallToolResult result = call("canvas.createNode", Map.of(
                "projectId", "prj_1",
                "kind", "text",
                "title", "Agent 节点",
                "position", Map.of("x", 10, "y", 20)));

        assertFalse(Boolean.TRUE.equals(result.isError()), String.valueOf(result.content()));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<JsonNode>> captor = ArgumentCaptor.forClass(List.class);
        verify(collab).applyServerOps(eq("prj_1"), captor.capture());
        JsonNode op = captor.getValue().get(0);
        assertEquals("node-create", op.path("op").asText());
        JsonNode node = op.path("node");
        assertEquals("text", node.path("kind").asText());
        assertEquals("Agent 节点", node.path("title").asText());
        assertTrue(node.path("id").asText().startsWith("node_"));
        assertEquals(10, node.path("box").path("x").asInt());
        assertTrue(node.path("config").isObject(), "config 缺省时落空对象");

        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) result.structuredContent();
        assertEquals(node.path("id").asText(), payload.get("nodeId"));
        assertEquals(9L, payload.get("seq"));
    }

    @Test
    void createNodeRejectsUnknownKindBeforeTouchingCase() {
        CallToolResult result = call("canvas.createNode", Map.of(
                "projectId", "prj_1", "kind", "bogus"));
        assertTrue(Boolean.TRUE.equals(result.isError()));
        assertEquals("invalid_params", errorCode(result));
        verify(collab, never()).applyServerOps(anyString(), any());
    }

    @Test
    void createNodeViewerRoleIsForbidden() {
        when(collab.applyServerOps(eq("prj_1"), any())).thenThrow(
                new ApiProblem(HttpStatus.FORBIDDEN, "project_forbidden", "当前角色为只读", false));

        CallToolResult result = call("canvas.createNode", Map.of("projectId", "prj_1", "kind", "text"));

        assertTrue(Boolean.TRUE.equals(result.isError()));
        assertEquals("project_forbidden", errorCode(result));
    }

    @Test
    void generationQueueRequiresIdempotencyKey() {
        CallToolResult result = call("generation.queue", Map.of(
                "projectId", "prj_1", "prompt", "一盏灯"));
        assertTrue(Boolean.TRUE.equals(result.isError()));
        assertEquals("invalid_params", errorCode(result));
        verify(generations, never()).createFromAgentIntent(anyString(), any(), anyString(), any(), anyString());
    }

    @Test
    void generationQueueGatesOnProjectEditorThenDelegates() {
        when(accessGuard.requireAccess("prj_1", ProjectAccessGuard.ROLE_EDITOR)).thenReturn("editor");
        when(generations.createFromAgentIntent(eq("prj_1"), eq("seedance-2.0-mini"), eq("一盏灯"),
                eq("16:9"), eq("mcp_idem_1")))
                .thenReturn(new GenerationTaskResponseDTO("generation-task.v1", "gen_1", "prj_1",
                        "shot_x", "seedance-2.0-mini", "queued", 1, null, List.of(), null,
                        Instant.parse("2026-09-26T00:00:00Z"), Instant.parse("2026-09-26T00:00:00Z"), null, 0,
                        "agent", "mcp_idem_1", "user-1"));

        CallToolResult result = call("generation.queue", Map.of(
                "projectId", "prj_1", "prompt", "一盏灯", "idempotencyKey", "idem_1",
                "model", "seedance-2.0-mini", "aspectRatio", "16:9"));

        assertFalse(Boolean.TRUE.equals(result.isError()), String.valueOf(result.content()));
        @SuppressWarnings("unchecked")
        Map<String, Object> payload = (Map<String, Object>) result.structuredContent();
        assertEquals("gen_1", payload.get("taskId"));
        assertEquals("queued", payload.get("status"));
        assertFalse(payload.containsKey("providerTaskId"), "内部 provider 句柄不透出");
    }

    @Test
    void generationQueueSurfacesRestrictedVideoPolicyBeforeCreatingATask() {
        doThrow(new ApiProblem(HttpStatus.FORBIDDEN, "project_action_restricted",
                "当前项目限制了协作者触发视频生成", false))
                .when(accessGuard).requireVideoGenerationAllowed("prj_1");

        CallToolResult result = call("generation.queue", Map.of(
                "projectId", "prj_1", "prompt", "一镜", "idempotencyKey", "idem_1"));

        assertTrue(Boolean.TRUE.equals(result.isError()));
        assertEquals("project_action_restricted", errorCode(result));
        verify(generations, never()).createFromAgentIntent(anyString(), any(), anyString(), any(), anyString());
    }

    @Test
    void generationStatusPropagatesNotFound() {
        when(generations.get("gen_other")).thenThrow(
                new ApiProblem(HttpStatus.NOT_FOUND, "generation_task_not_found", "生成任务不存在", false));

        CallToolResult result = call("generation.status", Map.of("taskId", "gen_other"));

        assertTrue(Boolean.TRUE.equals(result.isError()));
        assertEquals("generation_task_not_found", errorCode(result));
    }

    @Test
    void saTokenFailureMapsToAuthErrorCode() {
        when(projects.list()).thenThrow(new SaTokenException("no login"));

        CallToolResult result = call("project.list", Map.of());

        assertTrue(Boolean.TRUE.equals(result.isError()));
        assertEquals("auth_token_invalid", errorCode(result));
    }

    private CallToolResult call(String tool, Map<String, Object> args) {
        return registry.specifications().stream()
                .filter(spec -> spec.tool().name().equals(tool))
                .findFirst()
                .orElseThrow(() -> new AssertionError("tool not registered: " + tool))
                .callHandler()
                .apply(null, new CallToolRequest(tool, args));
    }

    @SuppressWarnings("unchecked")
    private String errorCode(CallToolResult result) {
        assertNotNull(result.structuredContent());
        return (String) ((Map<String, Object>) result.structuredContent()).get("code");
    }
}
