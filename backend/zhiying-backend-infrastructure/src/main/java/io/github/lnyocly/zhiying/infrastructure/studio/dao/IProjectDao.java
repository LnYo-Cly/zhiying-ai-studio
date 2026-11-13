package io.github.lnyocly.zhiying.infrastructure.studio.dao;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IProjectDao {

    @Select("""
            select id, owner_user_id, title, description, status, deleted_at, created_at, updated_at
            from studio_project
            where deleted_at is null
              and (owner_user_id = #{ownerUserId}
                   or exists (select 1 from studio_project_member m
                              where m.project_id = studio_project.id
                                and m.user_id = #{ownerUserId}))
            order by updated_at desc
            """)
    List<ProjectEntity> listByOwner(@Param("ownerUserId") String ownerUserId);

    @Select("""
            select id, owner_user_id, title, description, status, deleted_at, created_at, updated_at
            from studio_project
            where id = #{id}
              and deleted_at is null
              and (owner_user_id = #{ownerUserId}
                   or exists (select 1 from studio_project_member m
                              where m.project_id = studio_project.id
                                and m.user_id = #{ownerUserId}))
            """)
    ProjectEntity findOwned(@Param("id") String id, @Param("ownerUserId") String ownerUserId);

    @Select("""
            select role from v_project_access
            where project_id = #{projectId} and user_id = #{userId}
            """)
    String findRole(@Param("projectId") String projectId, @Param("userId") String userId);

    /** Y3-PR3：项目级 Agent 记忆开关；行缺失时按默认开启。 */
    @Select("""
            select coalesce((select agent_memory_enabled from studio_project where id = #{projectId}), true)
            """)
    boolean isAgentMemoryEnabled(@Param("projectId") String projectId);

    @Update("""
            update studio_project
            set agent_memory_enabled = #{enabled},
                updated_at = #{updatedAt}
            where id = #{projectId}
            """)
    int updateAgentMemoryEnabled(@Param("projectId") String projectId,
                                 @Param("enabled") boolean enabled,
                                 @Param("updatedAt") Instant updatedAt);

    @Insert("""
            insert into studio_project (id, owner_user_id, title, description, status, deleted_at, created_at, updated_at)
            values (#{id}, #{ownerUserId}, #{title}, #{description}, #{status}, #{deletedAt}, #{createdAt}, #{updatedAt})
            """)
    int insert(ProjectEntity project);

    @Update("""
            update studio_project
            set title = #{title},
                description = #{description},
                status = #{status},
                updated_at = #{updatedAt}
            where id = #{id}
              and owner_user_id = #{ownerUserId}
              and deleted_at is null
            """)
    int updateOwned(ProjectEntity project);

    @Update("""
            update studio_project
            set deleted_at = #{deletedAt},
                updated_at = #{updatedAt}
            where id = #{id}
              and owner_user_id = #{ownerUserId}
              and deleted_at is null
            """)
    int softDeleteOwned(
            @Param("id") String id,
            @Param("ownerUserId") String ownerUserId,
            @Param("deletedAt") Instant deletedAt,
            @Param("updatedAt") Instant updatedAt
    );
}
