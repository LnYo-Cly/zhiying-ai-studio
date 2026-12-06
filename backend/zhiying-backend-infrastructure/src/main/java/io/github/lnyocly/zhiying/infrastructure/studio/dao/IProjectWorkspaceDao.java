package io.github.lnyocly.zhiying.infrastructure.studio.dao;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;

@Mapper
public interface IProjectWorkspaceDao {

    @Select("""
            select project_id, document_json::text as document_json, revision, updated_at
            from studio_project_workspace
            where project_id = #{projectId}
            """)
    ProjectWorkspaceEntity find(@Param("projectId") String projectId);

    @Select("select revision from studio_project_workspace where project_id = #{projectId}")
    Long findRevision(@Param("projectId") String projectId);

    /** 房间 flush 的 revision CAS：仅当行仍停在该房间加载时的 revision 才落库（0 行 = 并发写者已推进）。 */
    @Update("""
            update studio_project_workspace
            set document_json = cast(#{documentJson} as jsonb),
                revision = revision + 1,
                last_applied_seq = #{lastAppliedSeq},
                updated_at = #{updatedAt},
                updated_by = #{updatedBy}
            where project_id = #{projectId}
              and revision = #{expectedRevision}
            """)
    int flushDocument(@Param("projectId") String projectId,
                      @Param("expectedRevision") long expectedRevision,
                      @Param("documentJson") String documentJson,
                      @Param("lastAppliedSeq") long lastAppliedSeq,
                      @Param("updatedAt") Instant updatedAt,
                      @Param("updatedBy") String updatedBy);

    @Select("""
            select revision, last_applied_seq as lastAppliedSeq, document_json::text as documentJson
            from studio_project_workspace
            where project_id = #{projectId}
            """)
    io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.WorkspaceSnapshot findSnapshot(@Param("projectId") String projectId);

    @Insert("""
            insert into studio_project_workspace
                (project_id, document_json, revision, last_applied_seq, updated_at, updated_by)
            values (#{projectId}, cast(#{documentJson} as jsonb), #{revision}, #{lastAppliedSeq},
                    #{updatedAt}, #{updatedBy})
            on conflict (project_id) do nothing
            """)
    int insert(ProjectWorkspaceEntity workspace);

    @Select("""
            select w.revision, w.updated_by as updatedBy, u.display_name as updatedByName
            from studio_project_workspace w
            left join identity_user u on u.id = w.updated_by
            where w.project_id = #{projectId}
            """)
    io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository.LastEditor findLastEditor(@Param("projectId") String projectId);

    @Update("""
            update studio_project_workspace
            set document_json = cast(#{documentJson} as jsonb),
                revision = revision + 1,
                updated_at = #{updatedAt},
                updated_by = #{updatedBy}
            where project_id = #{projectId}
              and revision = #{expectedRevision}
            """)
    int updateIfRevision(
            @Param("projectId") String projectId,
            @Param("expectedRevision") long expectedRevision,
            @Param("documentJson") String documentJson,
            @Param("updatedAt") Instant updatedAt,
            @Param("updatedBy") String updatedBy
    );
}
