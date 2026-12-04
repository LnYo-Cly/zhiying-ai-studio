package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.AddProjectMemberRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.Item;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectActionPolicyDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectMemberListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectActionPolicyRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.UpdateProjectMemberRoleRequestDTO;
import io.github.lnyocly.zhiying.cases.studio.IProjectMemberCase;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/projects/{projectId}/members")
public class ProjectMemberController {

    private final IProjectMemberCase members;

    public ProjectMemberController(IProjectMemberCase members) {
        this.members = members;
    }

    @GetMapping
    public ProjectMemberListResponseDTO list(@PathVariable String projectId) {
        return members.list(projectId);
    }

    /** C3：项目级高成本动作策略（仅 owner 可写，支持部分字段）。 */
    @PatchMapping("/policy")
    public ProjectActionPolicyDTO updatePolicy(@PathVariable String projectId,
                                               @RequestBody UpdateProjectActionPolicyRequestDTO request) {
        return members.updatePolicy(projectId, request);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Item add(@PathVariable String projectId, @RequestBody AddProjectMemberRequestDTO request) {
        return members.add(projectId, request);
    }

    @PatchMapping("/{userId}")
    public Item updateRole(@PathVariable String projectId, @PathVariable String userId,
                           @RequestBody UpdateProjectMemberRoleRequestDTO request) {
        return members.updateRole(projectId, userId, request);
    }

    @DeleteMapping("/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable String projectId, @PathVariable String userId) {
        members.remove(projectId, userId);
    }
}
