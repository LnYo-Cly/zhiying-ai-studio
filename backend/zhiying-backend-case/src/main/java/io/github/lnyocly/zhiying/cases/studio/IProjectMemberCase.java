package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.AddProjectMemberRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.Item;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectMemberListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectMemberRoleRequestDTO;

public interface IProjectMemberCase {

    ProjectMemberListResponseDTO list(String projectId);

    Item add(String projectId, AddProjectMemberRequestDTO request);

    Item updateRole(String projectId, String userId, UpdateProjectMemberRoleRequestDTO request);

    void remove(String projectId, String userId);
}
