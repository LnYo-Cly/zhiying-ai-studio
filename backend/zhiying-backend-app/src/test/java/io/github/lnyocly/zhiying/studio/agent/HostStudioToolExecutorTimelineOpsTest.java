package io.github.lnyocly.zhiying.studio.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.permission.AgentApprovalRequiredException;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.platform.openai.tool.Tool;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.HostStudioToolExecutor;
import io.github.lnyocly.zhiying.infrastructure.agent.runtime.StudioWorkspaceOps;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

/**
 * timeline.* 词表（ChatCut 对话式剪辑）：shape 校验正反用例 + ops 经审批卡
 * arguments 原样透传（前端再映射为 WorkspaceOp 落到 smart-clip 的 TimelineProject）。
 */
class HostStudioToolExecutorTimelineOpsTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String NODE = "node_clip_1";

    @AfterEach
    void cleanup() {
        AgentTurnContext.clear();
    }

    private static HostStudioToolExecutor executor() {
        return new HostStudioToolExecutor(MAPPER);
    }

    private static void turnContext() {
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of()));
    }

    private static String argsJson(String opsJson) {
        return "{\"summary\":\"edit timeline\",\"ops\":[" + opsJson + "]}";
    }

    /** 合法 op → 挂起审批；审批请求携带的 arguments 就是前端消费 ops 的载荷。 */
    private static void assertSuspends(String opsJson) {
        turnContext();
        String args = argsJson(opsJson);
        AgentApprovalRequiredException ex = assertThrows(AgentApprovalRequiredException.class,
                () -> executor().execute(AgentToolCall.builder()
                        .name("workspace_propose_ops").arguments(args).build()));
        assertEquals("workspace_propose_ops", ex.getRequest().getToolName());
        assertEquals(args, ex.getRequest().getArguments(),
                "ops must pass through to the approval payload verbatim");
    }

    /** 非法 op → 直接回执 ok:false（不挂审批），错误信息含定位。 */
    private static void assertRejected(String opsJson, String expectedErrorPart) throws Exception {
        turnContext();
        String out = executor().execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(argsJson(opsJson)).build());
        assertTrue(out.contains("\"ok\":false"), "expected rejection, got: " + out);
        assertTrue(out.contains(expectedErrorPart),
                "error should mention '" + expectedErrorPart + "': " + out);
    }

    // ---------- 正向：8 个 kind 各一 ----------

    @Test
    void splitValidSuspends() {
        assertSuspends("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE
                + "\",\"atSeconds\":12.5}");
        assertSuspends("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE
                + "\",\"atSeconds\":3,\"clipIds\":[\"c1\",\"c2\"]}");
    }

    @Test
    void trimValidSuspends() {
        assertSuspends("{\"kind\":\"timeline.trim\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"edge\":\"start\",\"toSeconds\":2.0}");
        assertSuspends("{\"kind\":\"timeline.trim\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"edge\":\"end\",\"toSeconds\":9}");
    }

    @Test
    void removeClipsValidSuspends() {
        assertSuspends("{\"kind\":\"timeline.removeClips\",\"nodeId\":\"" + NODE
                + "\",\"clipIds\":[\"c1\"]}");
    }

    @Test
    void moveClipValidSuspends() {
        assertSuspends("{\"kind\":\"timeline.moveClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"startSeconds\":4.25}");
        assertSuspends("{\"kind\":\"timeline.moveClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"trackId\":\"track_b\",\"startSeconds\":0}");
    }

    @Test
    void duplicateClipsValidSuspends() {
        assertSuspends("{\"kind\":\"timeline.duplicateClips\",\"nodeId\":\"" + NODE
                + "\",\"clipIds\":[\"c1\",\"c2\"],\"dtSeconds\":6}");
    }

    @Test
    void updateClipValidSuspends() {
        assertSuspends("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{\"title\":\"新标题\"}}");
        assertSuspends("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{\"start\":1.5,\"duration\":3}}");
    }

    @Test
    void addCaptionValidSuspends() {
        assertSuspends("{\"kind\":\"timeline.addCaption\",\"nodeId\":\"" + NODE
                + "\",\"start\":1,\"duration\":2.5,\"text\":\"你好世界\"}");
        assertSuspends("{\"kind\":\"timeline.addCaption\",\"nodeId\":\"" + NODE
                + "\",\"start\":0,\"duration\":1,\"text\":\"字幕\",\"title\":\"开场白\"}");
    }

    @Test
    void setTrackFlagValidSuspends() {
        assertSuspends("{\"kind\":\"timeline.setTrackFlag\",\"nodeId\":\"" + NODE
                + "\",\"trackId\":\"t1\",\"muted\":true}");
        assertSuspends("{\"kind\":\"timeline.setTrackFlag\",\"nodeId\":\"" + NODE
                + "\",\"trackId\":\"t1\",\"name\":\"配乐\",\"hidden\":false,\"locked\":true}");
    }

    // ---------- 反向：每类校验语义 ----------

    @Test
    void nonObjectOpRejected() throws Exception {
        assertRejected("42", "must be an object");
        assertRejected("{\"nodeId\":\"" + NODE + "\"}", ".kind is required");
    }

    @Test
    void unknownTimelineKindRejected() throws Exception {
        assertRejected("{\"kind\":\"timeline.explode\",\"nodeId\":\"" + NODE + "\"}",
                "not a supported timeline op");
    }

    @Test
    void splitRejectsBadArgs() throws Exception {
        assertRejected("{\"kind\":\"timeline.split\",\"atSeconds\":5}", ".nodeId is required");
        assertRejected("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE + "\"}",
                ".atSeconds must be a number or a seconds string");
        assertRejected("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE
                + "\",\"atSeconds\":\"soon\"}", ".atSeconds must be a number or a seconds string");
        assertRejected("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE
                + "\",\"atSeconds\":5,\"clipIds\":[]}", ".clipIds must be a non-empty array");
        assertRejected("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE
                + "\",\"atSeconds\":5,\"bogus\":1}", "unknown field: bogus");
    }

    /** 秒字段容错：数字字符串与 mm:ss/hh:mm:ss 形态放行（前端 numberish 解析消费）。 */
    @Test
    void secondsStringFormsAccepted() {
        assertSuspends("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE
                + "\",\"atSeconds\":\"5\"}");
        assertSuspends("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE
                + "\",\"atSeconds\":\"1:23\"}");
        assertSuspends("{\"kind\":\"timeline.trim\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"edge\":\"end\",\"toSeconds\":\"1:02:03.5\"}");
        assertSuspends("{\"kind\":\"timeline.duplicateClips\",\"nodeId\":\"" + NODE
                + "\",\"clipIds\":[\"c1\"],\"dtSeconds\":\"-4\"}");
    }

    /** 单批次 ops 上限：超限批次整体拒收。 */
    @Test
    void opsBatchCapEnforced() throws Exception {
        StringBuilder ops = new StringBuilder();
        for (int i = 0; i < StudioWorkspaceOps.MAX_OPS_PER_BATCH + 1; i++) {
            if (i > 0) ops.append(',');
            ops.append("{\"kind\":\"timeline.split\",\"nodeId\":\"").append(NODE)
                    .append("\",\"atSeconds\":").append(i).append('}');
        }
        assertRejected(ops.toString(), "ops must contain at most "
                + StudioWorkspaceOps.MAX_OPS_PER_BATCH + " entries");
    }

    @Test
    void trimRejectsBadArgs() throws Exception {
        assertRejected("{\"kind\":\"timeline.trim\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"edge\":\"middle\",\"toSeconds\":2}",
                ".edge must be");
        assertRejected("{\"kind\":\"timeline.trim\",\"nodeId\":\"" + NODE
                + "\",\"edge\":\"start\",\"toSeconds\":2}", ".clipId is required");
        assertRejected("{\"kind\":\"timeline.trim\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"edge\":\"end\",\"toSeconds\":\"x\"}",
                ".toSeconds must be a number or a seconds string");
    }

    @Test
    void removeClipsRejectsBadArgs() throws Exception {
        assertRejected("{\"kind\":\"timeline.removeClips\",\"nodeId\":\"" + NODE + "\"}",
                ".clipIds must be a non-empty array");
        assertRejected("{\"kind\":\"timeline.removeClips\",\"nodeId\":\"" + NODE
                + "\",\"clipIds\":[\" \"]}", ".clipIds[0] must be a non-empty string");
    }

    @Test
    void moveClipRejectsBadArgs() throws Exception {
        assertRejected("{\"kind\":\"timeline.moveClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\"}", ".startSeconds must be a number or a seconds string");
        assertRejected("{\"kind\":\"timeline.moveClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"trackId\":\"  \",\"startSeconds\":1}",
                ".trackId must be a non-empty string");
    }

    @Test
    void duplicateClipsRejectsBadArgs() throws Exception {
        assertRejected("{\"kind\":\"timeline.duplicateClips\",\"nodeId\":\"" + NODE
                + "\",\"clipIds\":[\"c1\"]}", ".dtSeconds must be a number or a seconds string");
    }

    @Test
    void updateClipRejectsBadArgs() throws Exception {
        assertRejected("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\"}", ".patch must be a non-empty object");
        assertRejected("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{}}", ".patch must be a non-empty object");
        assertRejected("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{\"speed\":3}}", ".patch has unknown field: speed");
        assertRejected("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{\"start\":\"soon\"}}",
                ".patch.start must be a number or a seconds string");
        assertRejected("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{\"transitionOut\":\"fade\"}}",
                ".patch.transitionOut must be");
    }

    /** patch 全集（标题/文本/音量/转场 + start/duration 几何字段）逐个放行。 */
    @Test
    void updateClipFullPatchAccepted() {
        assertSuspends("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{\"volume\":0.5}}");
        assertSuspends("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{\"text\":\"字幕\",\"transitionOut\":\"dissolve\",\"transitionMs\":800}}");
        assertSuspends("{\"kind\":\"timeline.updateClip\",\"nodeId\":\"" + NODE
                + "\",\"clipId\":\"c1\",\"patch\":{\"start\":\"1:10\",\"duration\":\"5.5\"}}");
    }

    @Test
    void addCaptionRejectsBadArgs() throws Exception {
        assertRejected("{\"kind\":\"timeline.addCaption\",\"nodeId\":\"" + NODE
                + "\",\"start\":1,\"duration\":2}", ".text is required");
        assertRejected("{\"kind\":\"timeline.addCaption\",\"nodeId\":\"" + NODE
                + "\",\"start\":1,\"duration\":2,\"text\":\" \"}", ".text is required");
        assertRejected("{\"kind\":\"timeline.addCaption\",\"nodeId\":\"" + NODE
                + "\",\"duration\":2,\"text\":\"hi\"}", ".start must be a number or a seconds string");
    }

    @Test
    void setTrackFlagRejectsBadArgs() throws Exception {
        assertRejected("{\"kind\":\"timeline.setTrackFlag\",\"nodeId\":\"" + NODE + "\"}",
                ".trackId is required");
        assertRejected("{\"kind\":\"timeline.setTrackFlag\",\"nodeId\":\"" + NODE
                + "\",\"trackId\":\"t1\"}", "at least one of muted/hidden/locked/name");
        assertRejected("{\"kind\":\"timeline.setTrackFlag\",\"nodeId\":\"" + NODE
                + "\",\"trackId\":\"t1\",\"muted\":\"yes\"}", ".muted must be a boolean");
        assertRejected("{\"kind\":\"timeline.setTrackFlag\",\"nodeId\":\"" + NODE
                + "\",\"trackId\":\"t1\",\"name\":\"  \"}", ".name must be a non-empty string");
    }

    // ---------- 透传 / 兼容性 ----------

    /** 非 timeline kind 维持宽松透传（前端对历史 kind 变体有归一容忍）。 */
    @Test
    void canvasOpsStayPermissive() {
        assertSuspends("{\"kind\":\"add-node\",\"nodeKind\":\"shot\"}");
        assertSuspends("{\"kind\":\"addEdge\",\"a\":\"n1\",\"b\":\"n2\"}");
    }

    /** 批准的续跑：matched grant → approved_applied，opCount 反映透传的 ops 数。 */
    @Test
    void approvedTimelineOpsReturnApplied() throws Exception {
        String args = argsJson("{\"kind\":\"timeline.split\",\"nodeId\":\"" + NODE
                + "\",\"atSeconds\":12.5},{\"kind\":\"timeline.addCaption\",\"nodeId\":\""
                + NODE + "\",\"start\":0,\"duration\":1.5,\"text\":\"hi\"}");
        Map<String, Object> parsed = MAPPER.readValue(args, Map.class);
        AgentTurnContext.set(new AgentTurnContext("u1", "ws1", "ses1", Map.of(),
                new AgentTurnContext.ApprovalGrant("workspace_propose_ops", parsed, true, Map.of())));
        String out = executor().execute(AgentToolCall.builder()
                .name("workspace_propose_ops").arguments(args).build());
        assertTrue(out.contains("approved_applied"), out);
        assertTrue(out.contains("\"opCount\":2"), out);
    }

    /** 工具声明必须把 8 个 timeline kind 广告给模型（与前端契约字符串一致）。 */
    @Test
    void proposeOpsSpecAdvertisesTimelineKinds() {
        for (Object spec : HostStudioToolExecutor.allToolSpecs()) {
            if (spec instanceof Tool tool && tool.getFunction() != null
                    && "workspace_propose_ops".equals(tool.getFunction().getName())) {
                String opsDescription = tool.getFunction().getParameters()
                        .getProperties().get("ops").getDescription();
                for (String kind : StudioWorkspaceOps.TIMELINE_OP_KINDS) {
                    assertTrue(opsDescription.contains(kind),
                            "timeline op must be advertised to the model: " + kind);
                }
                assertEquals(8, StudioWorkspaceOps.TIMELINE_OP_KINDS.size());
                return;
            }
        }
        fail("workspace_propose_ops spec missing from advertised tools");
    }
}
