package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import java.time.Instant;

public interface ProjectWorkspaceRepository {
    ProjectWorkspaceEntity find(String projectId);
    int insert(ProjectWorkspaceEntity workspace);
    int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy);

    /** 协作 P0：最近一次保存者（显示名），供「他人正在编辑」提示。 */
    LastEditor findLastEditor(String projectId);

    /** revision + 保存者显示名。 */
    record LastEditor(long revision, String updatedBy, String updatedByName) {
    }

    /** 协作 P0：轻量版本号（无文档载荷）。 */
    default Long findRevision(String projectId) {
        ProjectWorkspaceEntity workspace = find(projectId);
        return workspace == null ? null : workspace.getRevision();
    }
}
