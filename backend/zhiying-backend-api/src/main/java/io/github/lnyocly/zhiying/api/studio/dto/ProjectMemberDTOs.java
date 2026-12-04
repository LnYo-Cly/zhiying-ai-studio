package io.github.lnyocly.zhiying.api.studio.dto;

import java.time.Instant;
import java.util.List;

/** 协作 P0：项目成员管理；C3 追加项目级高成本动作策略。 */
public final class ProjectMemberDTOs {

    private ProjectMemberDTOs() {
    }

    public record ProjectMemberListResponseDTO(
            String schemaVersion,
            String projectId,
            List<Item> members,
            ProjectActionPolicyDTO policy
    ) {
        public static final String SCHEMA = "project-member-list.v1";
    }

    public record Item(
            String userId,
            String email,
            String displayName,
            String role,
            Instant createdAt
    ) {
    }

    /** 仅约束 editor；owner 恒可、viewer 沿用只读拦截。 */
    public record ProjectActionPolicyDTO(
            boolean editorCanApproveAgent,
            boolean editorCanGenerateVideo
    ) {
    }

    /** 部分更新：缺省字段保持当前值。 */
    public record UpdateProjectActionPolicyRequestDTO(
            Boolean editorCanApproveAgent,
            Boolean editorCanGenerateVideo
    ) {
    }

    public record AddProjectMemberRequestDTO(
            String email,
            String role
    ) {
    }

    public record UpdateProjectMemberRoleRequestDTO(
            String role
    ) {
    }
}
