package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import java.util.List;

public interface ProjectMemberRepository {

    /** 含 owner 行（union），join 用户表带 email/displayName。 */
    List<ProjectMemberEntity> listByProject(String projectId);

    ProjectMemberEntity find(String projectId, String userId);

    /** id/invitedBy 由 case 层生成与提供。 */
    int insert(ProjectMemberEntity member, String invitedBy);

    int updateRole(String projectId, String userId, String role);

    int delete(String projectId, String userId);
}
