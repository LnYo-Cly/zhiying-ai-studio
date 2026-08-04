package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import java.time.Instant;

public interface ProjectWorkspaceRepository {
    ProjectWorkspaceEntity find(String projectId);
    int insert(ProjectWorkspaceEntity workspace);
    int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt);
}
