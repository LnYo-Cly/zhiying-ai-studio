package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentProjectMemoryExtractionPort;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 成功回合 → 项目记忆抽取投递（Y3-PR3 / G6，设计 §4.2）。
 *
 * <p>放在独立的 case 类里，是为了让 {@link StudioAgentTurnRunner} 只多一行调用（它已接近行数上限）。
 * 投递的输入只有三样：本轮 user 文本、assistant 最终文本、工具调用<b>名称</b>摘要。
 * reasoning 原文在 {@code parts_json} 里，但这里刻意不读 reasoning part——思维链不是记忆。
 *
 * <p>调用点保证：run 已落 {@code succeeded}（截断/失败回合在上游 return），且只有新用户回合
 * （恢复回合没有本轮 user 文本）。
 */
final class AgentMemoryWriteback {

    private AgentMemoryWriteback() {
    }

    static void dispatch(AgentProjectMemoryExtractionPort port, AgentSessionEntity session,
                         AgentRunEntity run, SendMessageRequestDTO request, String assistantText,
                         List<Map<String, Object>> parts) {
        if (port == null || request == null || session.getProjectId() == null) {
            return;
        }
        port.submit(new AgentProjectMemoryExtractionPort.Request(
                session.getUserId(), session.getProjectId(), session.getWorkspaceId(), session.getId(),
                run.getId(), session.getProviderId(), session.getModelId(), session.getProtocol(),
                request.text(), assistantText, toolSummary(parts)));
    }

    /** 工具名 + 成败，不含参数与输出原文：摘要只用于让抽取器知道「这轮做过什么」。 */
    private static String toolSummary(List<Map<String, Object>> parts) {
        if (parts == null) {
            return "";
        }
        return parts.stream()
                .filter(part -> "tool".equals(part.get("type")))
                .map(part -> String.valueOf(part.get("toolName"))
                        + (Boolean.FALSE.equals(part.get("ok")) ? "(failed)" : ""))
                .collect(Collectors.joining(", "));
    }
}
