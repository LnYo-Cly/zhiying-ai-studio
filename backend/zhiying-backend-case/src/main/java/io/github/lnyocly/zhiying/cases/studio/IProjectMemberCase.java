package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.AddProjectMemberRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.Item;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectActionPolicyDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectMemberListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectActionPolicyRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectMemberRoleRequestDTO;

public interface IProjectMemberCase {

    ProjectMemberListResponseDTO list(String projectId);

    /** C3：仅 owner 可写；返回更新后的完整策略。 */
    ProjectActionPolicyDTO updatePolicy(String projectId, UpdateProjectActionPolicyRequestDTO request);

    Item add(String projectId, AddProjectMemberRequestDTO request);

    Item updateRole(String projectId, String userId, UpdateProjectMemberRoleRequestDTO request);

    void remove(String projectId, String userId);
}
