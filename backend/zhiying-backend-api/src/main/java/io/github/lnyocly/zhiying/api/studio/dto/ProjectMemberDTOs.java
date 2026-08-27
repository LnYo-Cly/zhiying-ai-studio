package io.github.lnyocly.zhiying.api.studio.dto;

import java.time.Instant;
import java.util.List;

/** 协作 P0：项目成员管理的请求/响应 DTO。 */
public final class ProjectMemberDTOs {

    private ProjectMemberDTOs() {
    }

    public record ProjectMemberListResponseDTO(
            String schemaVersion,
            String projectId,
            List<Item> members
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
