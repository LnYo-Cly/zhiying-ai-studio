package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import java.time.Instant;
import java.util.List;

public interface ProjectRepository {
    List<ProjectEntity> listByOwner(String ownerUserId);
    ProjectEntity findOwned(String id, String ownerUserId);
    int insert(ProjectEntity project);
    int updateOwned(ProjectEntity project);
    int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt);
}
