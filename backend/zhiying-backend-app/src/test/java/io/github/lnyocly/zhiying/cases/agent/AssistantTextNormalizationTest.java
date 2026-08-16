package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.AgentMessageResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Anthropic-compatible providers disagree on the shape of a final message. Without
 * normalization the chat panel renders raw content-block envelopes.
 */
class AssistantTextNormalizationTest {

    private final StudioAgentCaseImpl service = new StudioAgentCaseImpl(
            null, null, null, null, null, null, null, null, null, null, null, new ObjectMapper());

    @Test
    void keepsPlainTextUntouched() {
        assertEquals("已为画布提议两个节点。", service.normalizeAssistantText("已为画布提议两个节点。"));
        assertEquals("", service.normalizeAssistantText(null));
    }

    @Test
    void unwrapsJsonContentBlocks() {
        assertEquals("hello world",
                service.normalizeAssistantText("[{\"type\":\"text\",\"text\":\"hello \"},{\"type\":\"text\",\"text\":\"world\"}]"));
    }

    @Test
    void unwrapsMinimaxDoubleWrappedBlocksObservedInTheStudioPanel() {
        String raw = "[{type=input_text, text=[{\"type\":\"input_text\","
                + "\"text\":\"提议已记录：previewId=prev_7cb711c2，状态 pending_host_apply。包含：\\n"
                + "- 主角色卡（character）\\n- 场景卡（scene）\"}]}]";

        String normalized = service.normalizeAssistantText(raw);

        assertFalse(normalized.contains("input_text"), "content-block envelope leaked: " + normalized);
        assertFalse(normalized.contains("previewId=prev_7cb711c2\\n"), "escape sequence left literal");
        assertTrue(normalized.startsWith("提议已记录："), normalized);
        assertTrue(normalized.contains("\n- 场景卡（scene）"), "newlines not decoded: " + normalized);
    }

    @Test
    void leavesUnrecognizedBracketedTextAlone() {
        assertEquals("[注意] 这是正文", service.normalizeAssistantText("[注意] 这是正文"));
    }

    @Test
    void unwrapsJavaToStringBlockWithTrailingMarker() {
        // 工作台实测形态：外层 Map.toString（key 不带引号）+ 尾部 " [blocked]" 标记。
        String raw = "{type=input_text,text=[{\"type\":\"input_text\",\"text\":\"使用'分镜规划'技能开始创作前，需要你先确认以下关键信息。\"}]} [blocked]";

        String normalized = service.normalizeAssistantText(raw);
        assertFalse(normalized.contains("input_text"), "content-block envelope leaked: " + normalized);
        assertFalse(normalized.contains("[blocked]"), "trailing marker leaked: " + normalized);
        assertTrue(normalized.startsWith("使用"), normalized);
    }

    @Test
    void salvagesTruncatedEnvelopeObservedInStudioRun() {
        // 工作台实测（agent_message parts）：外层未闭合的 Java toString 块，正文带转义换行。
        String raw = "[{type=input_text, text=[{\"type\":\"input_text\",\"text\":\"使用技能开始创作前需要确认:\\n1. 一句话灵感\\n2. 人物\"";

        String normalized = service.normalizeAssistantText(raw);
        assertFalse(normalized.contains("input_text"), "envelope leaked: " + normalized);
        assertTrue(normalized.startsWith("使用技能开始创作前需要确认"), normalized);
        assertTrue(normalized.contains("\n1. 一句话灵感"), "escapes not decoded: " + normalized);
    }

    @Test
    void unwrapsEscapedEnvelopeObservedInStudioRun() {
        // 工作台实测：值是双重编码（引号被转义）的 JSON 字符串。
        String raw = "[{type=input_text, text=[{\\\"type\\\":\\\"input_text\\\",\\\"text\\\":\\\"好的!我直接开干。\\n下一行\\\"}]";

        String normalized = service.normalizeAssistantText(raw);
        assertFalse(normalized.contains("input_text"), "envelope leaked: " + normalized);
        assertEquals("好的!我直接开干。\n下一行", normalized);
    }

    @Test
    void unwrapsTripleNestedEnvelopeObservedInStudioRun() {
        // 工作台实测（最深层形态）：合法 JSON → Java toString → 转义 JSON 三层嵌套。
        String raw = "[{\"type\":\"input_text\",\"text\":\"[{type=input_text, text=[{\\\"type\\\":\\\"input_text\\\",\\\"text\\\":\\\"已提议一份通用占位分镜。\\\"}]\"}";

        String normalized = service.normalizeAssistantText(raw);
        assertFalse(normalized.contains("input_text"), "envelope leaked: " + normalized);
        assertEquals("已提议一份通用占位分镜。", normalized);
    }

    @Test
    void historyReadSanitizesLegacyDirtyMessages() {
        // 契约 §12.2 出口净化：净化器上线前入库的存量脏消息，读出口（toMessage）剥壳。
        StudioAgentPayloadMapper mapper = new StudioAgentPayloadMapper(new ObjectMapper());
        AgentMessageEntity entity = new AgentMessageEntity();
        entity.setId("msg_1");
        entity.setSessionId("ses_1");
        entity.setRole("assistant");
        entity.setContentJson("{\"text\":\"[{\\\"type\\\":\\\"input_text\\\",\\\"text\\\":\\\"已提议占位分镜。\\\"}]\"}");
        entity.setPartsJson("[{\"type\":\"text\",\"partId\":\"text_0\",\"state\":\"done\","
                + "\"text\":\"[{type=input_text, text=[{\\\"type\\\":\\\"input_text\\\",\\\"text\\\":\\\"正文内容。\\\"}]\"}]");
        entity.setCreatedAt(java.time.Instant.now());

        AgentMessageResponseDTO dto = mapper.toMessage(entity);
        assertEquals("已提议占位分镜。", dto.content().get("text"));
        @SuppressWarnings("unchecked")
        java.util.Map<String, Object> part = ((java.util.List<java.util.Map<String, Object>>) dto.parts()).get(0);
        assertEquals("正文内容。", part.get("text"));
    }
}
