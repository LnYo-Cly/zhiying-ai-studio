package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** P1-2：op 应用器收敛语义——id 路径寻址、禁 replace-workspace、级联删边、拒绝路径。 */
class CollabOpApplierTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Test
    void propPatchAddressesShotsByIdNotArrayIndex() throws Exception {
        ObjectNode document = documentWithScriptNode();
        // 并发删除第一个 shot 后，下标会漂移；id 寻址必须不受影响
        CollabOpApplier.apply(document, op("{\"op\":\"prop-patch\",\"nodeId\":\"n_script\",\"pointer\":\"/content/scenes/id:sc_1/shots/id:sh_1/visual\",\"value\":\"夜巷追逐\"}"), 0);
        JsonNode shot = document.path("workflow").path("nodes").get(0).path("content").path("scenes").get(0).path("shots").get(0);
        assertEquals("夜巷追逐", shot.path("visual").asText());

        // 删掉 sh_1（整组重写 shots），sh_2 的 id 寻址依然准确——下标已从 1 漂移到 0
        CollabOpApplier.apply(document, op(
                "{\"op\":\"prop-patch\",\"nodeId\":\"n_script\",\"pointer\":\"/content/scenes/id:sc_1/shots\",\"value\":[{\"id\":\"sh_2\",\"visual\":\"保留\"}]}"), 0);
        CollabOpApplier.apply(document, op("{\"op\":\"prop-patch\",\"nodeId\":\"n_script\",\"pointer\":\"/content/scenes/id:sc_1/shots/id:sh_2/visual\",\"value\":\"天台对峙\"}"), 0);
        JsonNode second = document.path("workflow").path("nodes").get(0).path("content").path("scenes").get(0).path("shots").get(0);
        assertEquals("sh_2", second.path("id").asText());
        assertEquals("天台对峙", second.path("visual").asText());
    }

    @Test
    void numericArrayIndexIsRejected() throws Exception {
        ObjectNode document = documentWithScriptNode();
        assertThrows(CollabOpRejectedException.class, () ->
                CollabOpApplier.apply(document, op("{\"op\":\"prop-patch\",\"nodeId\":\"n_script\",\"pointer\":\"/content/scenes/0/shots/0/visual\",\"value\":\"x\"}"), 0));
    }

    @Test
    void replaceWorkspaceIsExplicitlyBanned() throws Exception {
        ObjectNode document = documentWithScriptNode();
        CollabOpRejectedException rejected = assertThrows(CollabOpRejectedException.class, () ->
                CollabOpApplier.apply(document, op("{\"op\":\"replace-workspace\"}"), 0));
        assertTrue(rejected.getMessage().contains("增量"));
    }

    @Test
    void nodeCreateRejectsDuplicateAndPatchRejectsMissing() throws Exception {
        ObjectNode document = documentWithScriptNode();
        assertThrows(CollabOpRejectedException.class, () ->
                CollabOpApplier.apply(document, op("{\"op\":\"node-create\",\"node\":{\"id\":\"n_script\"}}"), 0));
        assertThrows(CollabOpRejectedException.class, () ->
                CollabOpApplier.apply(document, op("{\"op\":\"prop-patch\",\"nodeId\":\"n_ghost\",\"pointer\":\"/title\",\"value\":\"x\"}"), 0));
    }

    @Test
    void nodeCreateReplayIsIdempotentForIdenticalPayload() throws Exception {
        ObjectNode document = documentWithScriptNode();
        String create = "{\"op\":\"node-create\",\"node\":{\"id\":\"n_replay\",\"kind\":\"text\",\"title\":\"新节点\","
                + "\"updatedAt\":\"2026-07-01T10:00:00Z\"}}";
        CollabOpApplier.apply(document, op(create), 0);
        int nodes = document.path("workflow").path("nodes").size();

        // 重放同一节点：时间戳抖动不算内容差异，校验放行、应用跳过不重复插入
        String replay = "{\"op\":\"node-create\",\"node\":{\"id\":\"n_replay\",\"kind\":\"text\",\"title\":\"新节点\","
                + "\"updatedAt\":\"2026-07-01T10:05:00Z\"}}";
        CollabOpApplier.validate(document, op(replay), 1);
        CollabOpApplier.apply(document, op(replay), 1);

        assertEquals(nodes, document.path("workflow").path("nodes").size());
        assertEquals(1, document.path("workflow").path("nodes").findValues("id").stream()
                .filter(id -> "n_replay".equals(id.asText())).count());

        // 内容不同仍拒绝，提示改用 prop-patch
        CollabOpRejectedException rejected = assertThrows(CollabOpRejectedException.class, () ->
                CollabOpApplier.apply(document,
                        op("{\"op\":\"node-create\",\"node\":{\"id\":\"n_replay\",\"kind\":\"text\",\"title\":\"改了\"}}"), 2));
        assertTrue(rejected.getMessage().contains("prop-patch"));
        assertThrows(CollabOpRejectedException.class, () -> CollabOpApplier.validate(document,
                op("{\"op\":\"node-create\",\"node\":{\"id\":\"n_replay\",\"kind\":\"text\",\"title\":\"改了\"}}"), 3));
    }

    @Test
    void nodeDeleteCascadesReferencingEdges() throws Exception {
        ObjectNode document = documentWithScriptNode();
        CollabOpApplier.apply(document, op("{\"op\":\"node-delete\",\"nodeId\":\"n_char\"}"), 0);
        JsonNode edges = document.path("workflow").path("edges");
        assertEquals(0, edges.size());
        // 幂等：重复删除是 no-op 不抛
        CollabOpApplier.apply(document, op("{\"op\":\"node-delete\",\"nodeId\":\"n_char\"}"), 0);
    }

    @Test
    void edgeUpsertWithDanglingEndpointIsIgnored() throws Exception {
        ObjectNode document = documentWithScriptNode();
        CollabOpApplier.apply(document, op(
                "{\"op\":\"edge-upsert\",\"edge\":{\"id\":\"e2\",\"kind\":\"reference\",\"source\":{\"nodeId\":\"n_ghost\",\"side\":\"output\"},\"target\":{\"nodeId\":\"n_script\",\"side\":\"input\"}}}"), 0);
        assertEquals(1, document.path("workflow").path("edges").size());
        // 合法边 upsert 同 id 覆盖
        CollabOpApplier.apply(document, op(
                "{\"op\":\"edge-upsert\",\"edge\":{\"id\":\"e1\",\"kind\":\"result\",\"source\":{\"nodeId\":\"n_char\",\"side\":\"output\"},\"target\":{\"nodeId\":\"n_script\",\"side\":\"input\"}}}"), 0);
        assertEquals("result", document.path("workflow").path("edges").get(0).path("kind").asText());
    }

    @Test
    void worldbookUpsertAndDeleteById() throws Exception {
        ObjectNode document = documentWithScriptNode();
        CollabOpApplier.apply(document, op("{\"op\":\"worldbook-upsert\",\"entry\":{\"id\":\"wb_1\",\"title\":\"主角\",\"details\":\"雨夜侦探\"}}"), 0);
        assertEquals("主角", document.path("worldbook").path("entries").get(0).path("title").asText());
        CollabOpApplier.apply(document, op("{\"op\":\"worldbook-upsert\",\"entry\":{\"id\":\"wb_1\",\"title\":\"主角（改）\",\"details\":\"\"}}"), 0);
        assertEquals(1, document.path("worldbook").path("entries").size());
        CollabOpApplier.apply(document, op("{\"op\":\"worldbook-delete\",\"entryId\":\"wb_1\"}"), 0);
        assertEquals(0, document.path("worldbook").path("entries").size());
    }

    @Test
    void appendWithDashWorksOnlyAtTail() throws Exception {
        ObjectNode document = documentWithScriptNode();
        CollabOpApplier.apply(document, op("{\"op\":\"prop-patch\",\"nodeId\":\"n_script\",\"pointer\":\"/content/scenes/id:sc_1/shots/-\",\"value\":{\"id\":\"sh_3\",\"visual\":\"新镜头\"}}"), 0);
        JsonNode shots = document.path("workflow").path("nodes").get(0).path("content").path("scenes").get(0).path("shots");
        assertEquals(3, shots.size());
        assertEquals("sh_3", shots.get(2).path("id").asText());
    }

    @Test
    void rehearsalOnDeepCopyDoesNotTouchOriginal() throws Exception {
        ObjectNode document = documentWithScriptNode();
        ObjectNode rehearsal = document.deepCopy();
        // 批 = [合法 node-create, 非法重复 create]：预演抛出，原文档必须不受任何污染
        try {
            CollabOpApplier.apply(rehearsal, op("{\"op\":\"node-create\",\"node\":{\"id\":\"n_new\"}}"), 0);
            CollabOpApplier.apply(rehearsal, op("{\"op\":\"node-create\",\"node\":{\"id\":\"n_script\"}}"), 1);
        } catch (CollabOpRejectedException expected) {
            // 预演副本可含半批效果，但权威文档必须原样
        }
        assertFalse(document.path("workflow").path("nodes").toString().contains("n_new"));
    }

    private static JsonNode op(String json) {
        try {
            return MAPPER.readTree(json);
        } catch (Exception exception) {
            throw new IllegalArgumentException(exception);
        }
    }

    private static ObjectNode documentWithScriptNode() throws Exception {
        return (ObjectNode) MAPPER.readTree("""
                {
                  "schemaVersion": "workspace-document.v1",
                  "workflow": {
                    "nodes": [
                      {"id": "n_script", "kind": "script", "title": "剧本",
                       "content": {"scenes": [{"id": "sc_1", "shots": [
                         {"id": "sh_1", "visual": "旧画面"},
                         {"id": "sh_2", "visual": "保留"}]}]}},
                      {"id": "n_char", "kind": "character", "title": "主角"}
                    ],
                    "edges": [
                      {"id": "e1", "kind": "reference",
                       "source": {"nodeId": "n_char", "side": "output"},
                       "target": {"nodeId": "n_script", "side": "input"}}
                    ]
                  },
                  "worldbook": {"entries": []}
                }
                """);
    }
}
