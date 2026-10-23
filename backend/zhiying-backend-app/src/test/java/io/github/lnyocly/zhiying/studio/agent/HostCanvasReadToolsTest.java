package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.WorkspaceDocumentPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.WorkspaceDocumentPort.Document;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** canvas_get_state / canvas_read_text / canvas_read_storyboard 读服务端文档，不读前端快照里的正文。 */
class HostCanvasReadToolsTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    @AfterEach
    void cleanup() {
        AgentTurnContext.clear();
    }

    @Test
    void getStateReadsServerDocument() throws Exception {
        JsonNode out = call(executor(document()), "canvas_get_state", "{}", Map.of("selectedNodeId", "n_text"));

        assertEquals("server", out.path("source").asText());
        assertEquals(2, out.path("nodeCount").asInt());
        assertEquals("n_text", out.path("nodes").get(0).path("id").asText());
        assertEquals("n_script", out.path("edges").get(0).path("target").asText());
        assertEquals("n_text", out.path("selectedNodeId").asText());
        assertEquals(1, out.path("worldbookEntryCount").asInt());
    }

    /** 项目存在但从未保存过：退回前端快照，而不是返回一张空的服务端画布。 */
    @Test
    void getStateFallsBackToClientSnapshotForNeverSavedProject() throws Exception {
        JsonNode out = call(executor(null), "canvas_get_state", "{}", Map.of("nodeCount", 7));

        assertEquals("client_snapshot", out.path("source").asText());
        assertEquals(7, out.path("nodeCount").asInt());
    }

    /** 本地画布不对应任何项目：不查端口，直接退回前端快照。 */
    @Test
    void localCanvasFallsBackWithoutAskingThePort() throws Exception {
        boolean[] asked = {false};
        WorkspaceDocumentPort port = (projectId, userId) -> {
            asked[0] = true;
            return Optional.empty();
        };
        AgentTurnContext.set(new AgentTurnContext("u1", "local-canvas", "ses1", Map.of("nodeCount", 3)));
        JsonNode out = MAPPER.readTree(new HostStudioToolExecutor(MAPPER, null, port)
                .execute(AgentToolCall.builder().name("canvas_get_state").arguments("{}").build()));

        assertEquals("client_snapshot", out.path("source").asText());
        assertFalse(asked[0]);
    }

    /** 非成员或项目不存在：三个读工具都报 project_not_found，不回退快照、不给正文。 */
    @Test
    void inaccessibleProjectIsProjectNotFound() throws Exception {
        HostStudioToolExecutor executor = new HostStudioToolExecutor(MAPPER, null, (projectId, userId) -> Optional.empty());

        for (String[] call : new String[][]{{"canvas_get_state", "{}"},
                {"canvas_read_text", "{\"nodeId\":\"n_text\"}"}, {"canvas_read_storyboard", "{\"nodeId\":\"n_script\"}"}}) {
            JsonNode out = call(executor, call[0], call[1], Map.of("nodeCount", 7, "nodes", "leak"));
            assertFalse(out.path("ok").asBoolean(true), call[0]);
            assertTrue(out.path("error").asText().startsWith("project_not_found"), call[0] + ": " + out);
            assertFalse(out.has("nodes"), call[0]);
        }
    }

    /** 剧本正文：有 screenplay.source 读整篇，没有时按场拼场景头和场正文。 */
    @Test
    void readTextOnScriptReadsScreenplay() throws Exception {
        JsonNode scenes = call(executor(document()), "canvas_read_text", "{\"nodeId\":\"n_script\"}", Map.of());
        assertEquals("screenplay", scenes.path("field").asText());
        assertEquals("INT. 天台 - 夜\n他走到栏杆边。\n\nEXT. 街道 - 日\n", scenes.path("text").asText());

        ObjectNode doc = (ObjectNode) MAPPER.readTree(document());
        ((ObjectNode) doc.path("workflow").path("nodes").get(1).path("content"))
                .putObject("screenplay").put("format", "fountain").put("source", "FADE IN:");
        JsonNode source = call(executor(doc.toString()), "canvas_read_text", "{\"nodeId\":\"n_script\"}", Map.of());
        assertEquals("FADE IN:", source.path("text").asText());
    }

    @Test
    void readTextPagesLongBody() throws Exception {
        HostStudioToolExecutor executor = executor(document());

        JsonNode first = call(executor, "canvas_read_text", "{\"nodeId\":\"n_text\"}", Map.of());
        assertEquals("body", first.path("field").asText());
        assertEquals(9_000, first.path("total").asInt());
        assertEquals(8_000, first.path("text").asText().length());
        assertEquals(8_000, first.path("nextOffset").asInt());

        JsonNode second = call(executor, "canvas_read_text", "{\"nodeId\":\"n_text\",\"offset\":8000}", Map.of());
        assertEquals(1_000, second.path("text").asText().length());
        assertTrue(second.path("nextOffset").isNull());
    }

    @Test
    void readTextOnUnknownNodeIsAnError() throws Exception {
        JsonNode out = call(executor(document()), "canvas_read_text", "{\"nodeId\":\"n_missing\"}", Map.of());

        assertFalse(out.path("ok").asBoolean());
    }

    @Test
    void readStoryboardFlattensScenesAndPages() throws Exception {
        HostStudioToolExecutor executor = executor(document());

        JsonNode page = call(executor, "canvas_read_storyboard", "{\"nodeId\":\"n_script\",\"limit\":2}", Map.of());
        assertEquals(3, page.path("totalShots").asInt());
        assertEquals(2, page.path("shots").size());
        assertEquals("INT. 天台 - 夜", page.path("shots").get(0).path("sceneHeading").asText());
        assertEquals(2, page.path("nextShot").asInt());

        JsonNode last = call(executor, "canvas_read_storyboard", "{\"nodeId\":\"n_script\",\"fromShot\":2}", Map.of());
        assertEquals("EXT. 街道 - 日", last.path("shots").get(0).path("sceneHeading").asText());
        assertTrue(last.path("nextShot").isNull());
    }

    @Test
    void readStoryboardRejectsNonScriptNode() throws Exception {
        JsonNode out = call(executor(document()), "canvas_read_storyboard", "{\"nodeId\":\"n_text\"}", Map.of());

        assertFalse(out.path("ok").asBoolean());
    }

    /** 端口按 (projectId, userId) 取文档：会话的 workspaceId 与 userId 原样传入。 */
    @Test
    void readsUseSessionWorkspaceAndUser() throws Exception {
        String[] seen = new String[2];
        WorkspaceDocumentPort port = (projectId, userId) -> {
            seen[0] = projectId;
            seen[1] = userId;
            return Optional.empty();
        };
        call(new HostStudioToolExecutor(MAPPER, null, port), "canvas_get_state", "{}", Map.of());

        assertEquals("prj_1", seen[0]);
        assertEquals("u1", seen[1]);
    }

    private static HostStudioToolExecutor executor(String documentJson) {
        WorkspaceDocumentPort port = (projectId, userId) -> Optional.of(new Document(documentJson));
        return new HostStudioToolExecutor(MAPPER, null, port);
    }

    private static JsonNode call(HostStudioToolExecutor executor, String tool, String args,
                                 Map<String, Object> snapshot) throws Exception {
        AgentTurnContext.set(new AgentTurnContext("u1", "prj_1", "ses1", snapshot));
        return MAPPER.readTree(executor.execute(AgentToolCall.builder().name(tool).arguments(args).build()));
    }

    private static String document() {
        ObjectNode doc = MAPPER.createObjectNode();
        ObjectNode workflow = doc.putObject("workflow");
        workflow.put("title", "短剧 A");
        ArrayNode nodes = workflow.putArray("nodes");
        ObjectNode text = nodes.addObject().put("id", "n_text").put("kind", "text").put("title", "旁白").put("status", "idle");
        text.putObject("content").put("kind", "text").put("body", "字".repeat(9_000));
        ObjectNode script = nodes.addObject().put("id", "n_script").put("kind", "script").put("title", "第一集").put("status", "idle");
        ObjectNode content = script.putObject("content").put("kind", "script").put("aspectRatio", "9:16");
        ArrayNode scenes = content.putArray("scenes");
        ObjectNode roof = scenes.addObject().put("heading", "INT. 天台 - 夜").put("body", "他走到栏杆边。");
        roof.putArray("shots").add(shot(1)).add(shot(2));
        scenes.addObject().put("heading", "EXT. 街道 - 日").putArray("shots").add(shot(3));
        workflow.putArray("edges").addObject()
                .set("source", MAPPER.createObjectNode().put("nodeId", "n_text"));
        ((ObjectNode) workflow.path("edges").get(0)).set("target", MAPPER.createObjectNode().put("nodeId", "n_script"));
        doc.putObject("worldbook").putArray("entries").addObject().put("title", "主角");
        return doc.toString();
    }

    private static ObjectNode shot(int number) {
        return MAPPER.createObjectNode().put("number", number).put("visual", "镜头 " + number);
    }
}
