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
     * P1 实时画布：协作房间的权威 flush——受 expectedRevision 守卫（CAS），命中则 revision+1
     * 并推进 last_applied_seq（同事务行更新）；0 行表示行已被并发写者（老 PUT 通道 / 其他实例
     * flush）推进，调用方须按 findSnapshot + op-log 尾部重放重建房间后重试。房间加载时无行
     * （expectedRevision=0）走 INSERT 建行，并同写 last_applied_seq，使行基线与文档一致
     * （否则房间重载会重放已物化的 op）。
     */
    int flushDocument(String projectId, long expectedRevision, String documentJson, long lastAppliedSeq,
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
