package io.github.lnyocly.zhiying.studio.agent.app;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Anthropic-compatible providers disagree on the shape of a final message. Without
 * normalization the chat panel renders raw content-block envelopes.
 */
class AssistantTextNormalizationTest {

    private final StudioAgentService service = new StudioAgentService(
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
}
