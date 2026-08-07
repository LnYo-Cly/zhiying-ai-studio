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

    @Insert("""
            insert into studio_project_workspace (project_id, document_json, revision, updated_at)
            values (#{projectId}, cast(#{documentJson} as jsonb), #{revision}, #{updatedAt})
            """)
    int insert(ProjectWorkspaceEntity workspace);

    @Update("""
            update studio_project_workspace
            set document_json = cast(#{documentJson} as jsonb),
                revision = revision + 1,
                updated_at = #{updatedAt}
            where project_id = #{projectId}
              and revision = #{expectedRevision}
            """)
    int updateIfRevision(
            @Param("projectId") String projectId,
            @Param("expectedRevision") long expectedRevision,
            @Param("documentJson") String documentJson,
            @Param("updatedAt") Instant updatedAt
    );
}
