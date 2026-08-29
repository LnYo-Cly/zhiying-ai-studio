package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import java.time.Instant;
import java.util.List;

public interface ProjectRepository {

    /** 项目访问角色：owner > editor > viewer。 */
    final String ROLE_OWNER = "owner";
    final String ROLE_EDITOR = "editor";
    final String ROLE_VIEWER = "viewer";

    List<ProjectEntity> listByOwner(String ownerUserId);
    ProjectEntity findOwned(String id, String ownerUserId);
    int insert(ProjectEntity project);
    int updateOwned(ProjectEntity project);
    int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt);

    /**
     * 用户对项目的访问角色（owner/editor/viewer）；非成员且非 owner 返回 null。
     * owner 来自 {@code studio_project.owner_user_id}，显式成员来自成员表——两者由
     * {@code v_project_access} 视图合并。
     */
    String findRole(String projectId, String userId);
}
