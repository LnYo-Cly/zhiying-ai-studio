package io.github.lnyocly.zhiying.infrastructure.studio.dao;

import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface IProjectMemberDao {

    @Select("""
            select a.project_id, a.user_id, u.email as user_email, u.display_name as user_display_name,
                   a.role, a.created_at
            from (
                select p.id as project_id, p.owner_user_id as user_id, 'owner'::varchar(16) as role, p.created_at
                from studio_project p
                where p.id = #{projectId} and p.deleted_at is null
                union all
                select m.project_id, m.user_id, m.role, m.created_at
                from studio_project_member m
                where m.project_id = #{projectId}
            ) a
            join identity_user u on u.id = a.user_id
            order by a.created_at
            """)
    List<ProjectMemberEntity> listByProject(@Param("projectId") String projectId);

    @Select("""
            select m.project_id, m.user_id, u.email as user_email, u.display_name as user_display_name,
                   m.role, m.created_at
            from studio_project_member m
            join identity_user u on u.id = m.user_id
            where m.project_id = #{projectId} and m.user_id = #{userId}
            """)
    ProjectMemberEntity find(@Param("projectId") String projectId, @Param("userId") String userId);

    @Insert("""
            insert into studio_project_member (id, project_id, user_id, role, invited_by, created_at)
            values (#{id}, #{projectId}, #{userId}, #{role}, #{invitedBy}, now())
            on conflict (project_id, user_id) do nothing
            """)
    int insert(@Param("id") String id,
               @Param("projectId") String projectId,
               @Param("userId") String userId,
               @Param("role") String role,
               @Param("invitedBy") String invitedBy);

    @Update("""
            update studio_project_member set role = #{role} where project_id = #{projectId} and user_id = #{userId}
            """)
    int updateRole(@Param("projectId") String projectId, @Param("userId") String userId, @Param("role") String role);

    @Delete("""
            delete from studio_project_member where project_id = #{projectId} and user_id = #{userId}
            """)
    int delete(@Param("projectId") String projectId, @Param("userId") String userId);
}
