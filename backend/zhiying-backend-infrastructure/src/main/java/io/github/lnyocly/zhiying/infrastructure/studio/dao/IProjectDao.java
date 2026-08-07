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
            where owner_user_id = #{ownerUserId}
              and deleted_at is null
            order by updated_at desc
            """)
    List<ProjectEntity> listByOwner(@Param("ownerUserId") String ownerUserId);

    @Select("""
            select id, owner_user_id, title, description, status, deleted_at, created_at, updated_at
            from studio_project
            where id = #{id}
              and owner_user_id = #{ownerUserId}
              and deleted_at is null
            """)
    ProjectEntity findOwned(@Param("id") String id, @Param("ownerUserId") String ownerUserId);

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
