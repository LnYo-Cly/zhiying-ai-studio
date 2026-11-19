package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalItemRequestDTO;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * C3：Agent 审批入口的项目级高成本动作策略。
 *
 * <p>只有 {@code approve} 受策略约束：{@code reject} 恒放行，否则受限 editor 连自己挂起的
 * 等待都无法清理，会话会永久卡在 waiting_approval。批准 {@code request_generation} 且含
 * video 项时再叠加视频开关（单条请求缺省即默认视频模型，批次看仍被选中的 video 项）。
 *
 * <p>guard 为 null 只在无持久化的兼容 wiring 里出现（旧单测）：此时不拦截。
 */
final class StudioAgentActionPolicy {

    /** Mirror of HostStudioToolExecutor.REQUEST_GENERATION (tool-name contract). */
    private static final String TOOL_REQUEST_GENERATION = "request_generation";
    private static final String MODALITY_VIDEO = "video";

    private final ProjectAccessGuard accessGuard;

    StudioAgentActionPolicy(ProjectAccessGuard accessGuard) {
        this.accessGuard = accessGuard;
    }

    void requireApprovalAllowed(AgentSessionEntity session, String toolName,
                                Map<String, Object> arguments, ApprovalDecisionRequestDTO request) {
        if (accessGuard == null || session == null || request == null
                || !"approve".equals(request.decision())) {
            return;
        }
        String projectId = session.getProjectId();
        if (projectId == null || projectId.isBlank()) return;
        String userId = session.getUserId();
        accessGuard.requireAgentApprovalAllowed(projectId, userId);
        if (TOOL_REQUEST_GENERATION.equals(toolName) && includesVideo(arguments, request)) {
            accessGuard.requireVideoGenerationAllowed(projectId, userId);
        }
    }

    /** 单条 request_generation 就是视频（缺省即默认视频模型）；批次只看仍被选中的 video 项。 */
    static boolean includesVideo(Map<String, Object> arguments, ApprovalDecisionRequestDTO request) {
        Object raw = arguments == null ? null : arguments.get("items");
        if (!(raw instanceof List<?> items) || items.isEmpty()) return true;
        Map<Integer, Boolean> selectionOverrides = new HashMap<>();
        if (request != null && request.items() != null) {
            for (ApprovalItemRequestDTO item : request.items()) {
                if (item != null && item.index() != null) {
                    selectionOverrides.put(item.index(), item.selected());
                }
            }
        }
        for (Object row : items) {
            if (!(row instanceof Map<?, ?> item) || !MODALITY_VIDEO.equals(text(item.get("modality")))) {
                continue;
            }
            Boolean override = item.get("index") instanceof Number index
                    ? selectionOverrides.get(index.intValue()) : null;
            boolean selected = override != null ? override : !Boolean.FALSE.equals(item.get("selected"));
            if (selected) return true;
        }
        return false;
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }
}
