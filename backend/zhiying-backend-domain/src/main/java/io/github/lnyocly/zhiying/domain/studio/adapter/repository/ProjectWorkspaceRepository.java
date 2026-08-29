package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import java.time.Instant;

public interface ProjectWorkspaceRepository {
    ProjectWorkspaceEntity find(String projectId);
    int insert(ProjectWorkspaceEntity workspace);
    int updateIfRevision(String projectId, long expectedRevision, String documentJson, Instant updatedAt, String updatedBy);

    /** 协作 P0：最近一次保存者（显示名），供「他人正在编辑」提示。 */
    LastEditor findLastEditor(String projectId);

    /**
     * P1 实时画布：协作房间的权威 flush——revision+1 并推进 last_applied_seq（同事务行更新）。
     * 房间是协作开启后的唯一写者；老 PUT 通道并存期的冲突由 revision CAS 暴露。
     */
    int flushDocument(String projectId, String documentJson, long lastAppliedSeq,
                      Instant updatedAt, String updatedBy);

    /** 房间重建基线：文档 + 已应用到的 seq。 */
    WorkspaceSnapshot findSnapshot(String projectId);

    /** flush 的快照载荷（documentJson 即 {@code {schemaVersion, workflow, worldbook}}）。 */
    record WorkspaceSnapshot(long revision, long lastAppliedSeq, String documentJson) {
    }

    /** revision + 保存者显示名。 */
    record LastEditor(long revision, String updatedBy, String updatedByName) {
    }

    /** 协作 P0：轻量版本号（无文档载荷）。 */
    default Long findRevision(String projectId) {
        ProjectWorkspaceEntity workspace = find(projectId);
        return workspace == null ? null : workspace.getRevision();
    }
}
