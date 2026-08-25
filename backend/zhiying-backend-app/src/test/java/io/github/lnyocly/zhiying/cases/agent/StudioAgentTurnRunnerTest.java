package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 世界书条目随快照拼入 agent 上下文（@标题 只是注意力引导，条目全量传递）。 */
class StudioAgentTurnRunnerTest {

    private static SendMessageRequestDTO request(String text, List<SendMessageRequestDTO.Attachment> attachments,
                                                 Map<String, Object> snapshot) {
        return new SendMessageRequestDTO(text, attachments, "req_test", snapshot);
    }

    @Test
    void worldbookEntriesAppendedToUserText() {
        Map<String, Object> snapshot = Map.of(
                "nodes", List.of(),
                "worldbookEntryCount", 2,
                "worldbookEntries", List.of(
                        Map.of("id", "w1", "kind", "character", "title", "林澈",
                                "summary", "冷静的年轻调查员。", "details", "黑色短发、偏瘦高。", "tags", List.of("主角")),
                        Map.of("id", "w2", "kind", "scene", "title", "雨夜天台",
                                "summary", "旧城区写字楼天台。", "details", "蓝紫霓虹背光。", "tags", List.of("地点"))));
        String out = StudioAgentTurnRunner.withAttachmentContext(request("@林澈 生成分镜", null, snapshot));
        assertTrue(out.startsWith("@林澈 生成分镜"));
        assertTrue(out.contains("[世界书设定] 用户可能用 @标题 指代这些设定："));
        assertTrue(out.contains("- 林澈（character）：冷静的年轻调查员。 黑色短发、偏瘦高。"));
        assertTrue(out.contains("- 雨夜天台（scene）：旧城区写字楼天台。 蓝紫霓虹背光。"));
    }

    @Test
    void nodeAttachmentAndWorldbookCoexist() {
        Map<String, Object> snapshot = Map.of(
                "nodes", List.of(Map.of("id", "n1", "kind", "script", "title", "第一幕", "status", "draft")),
                "worldbookEntryCount", 1,
                "worldbookEntries", List.of(Map.of("id", "w1", "kind", "rule", "title", "视觉基调",
                        "summary", "冷色高反差。", "details", "保留轮廓光。", "tags", List.of())));
        String out = StudioAgentTurnRunner.withAttachmentContext(request("继续",
                List.of(new SendMessageRequestDTO.Attachment("node", null, "n1")), snapshot));
        assertTrue(out.contains("[用户引用]"));
        assertTrue(out.contains("画布节点「第一幕」"));
        assertTrue(out.contains("[世界书设定]"));
        assertTrue(out.contains("- 视觉基调（rule）：冷色高反差。 保留轮廓光。"));
    }

    @Test
    void truncationNotedWhenCountExceedsSnapshotEntries() {
        Map<String, Object> snapshot = Map.of(
                "worldbookEntryCount", 25,
                "worldbookEntries", List.of(Map.of("id", "w1", "kind", "character", "title", "林澈",
                        "summary", "s", "details", "d", "tags", List.of())));
        String out = StudioAgentTurnRunner.withAttachmentContext(request("hi", null, snapshot));
        assertTrue(out.contains("（世界书共 25 条，快照仅含前 1 条）"));
    }

    @Test
    void noWorldbookKeepsTextUnchanged() {
        assertEquals("纯文本", StudioAgentTurnRunner.withAttachmentContext(request("纯文本", null, null)));
        assertEquals("纯文本", StudioAgentTurnRunner.withAttachmentContext(
                request("纯文本", null, Map.of("worldbookEntries", List.of()))));
    }
}
