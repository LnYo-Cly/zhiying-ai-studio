package io.github.lnyocly.zhiying.api.agent.dto;

import java.time.Instant;
import java.util.List;

public record AgentSessionResponseDTO(
        String id,
        String workspaceId,
        String projectId,
        String title,
        String status,
        String providerId,
        String modelId,
        String protocol,
        Instant createdAt,
        Instant updatedAt,
        Instant lastMessageAt,
        /** Skill public ids bound on this session (from metadata). */
        List<String> selectedSkillIds,
        /** Session permission mode (read_only | request_approval | auto). */
        String permissionMode
) {
}
