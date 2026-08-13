package io.github.lnyocly.zhiying.infrastructure.portal.dao;

import io.github.lnyocly.zhiying.domain.portal.model.AnnouncementEntity;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface IPortalAnnouncementAdminDao {

    @Select("""
            select id, label, body, action_type, action_ref, expires_at,
                   dismissible, enabled, sort_order, created_at, updated_at
            from portal_announcement
            order by sort_order, id
            """)
    List<AnnouncementEntity> findAll();

    @Select("""
            select id, label, body, action_type, action_ref, expires_at,
                   dismissible, enabled, sort_order, created_at, updated_at
            from portal_announcement
            where id = #{id}
            """)
    AnnouncementEntity findById(@Param("id") String id);

    @Insert("""
            insert into portal_announcement
                (id, label, body, action_type, action_ref, expires_at,
                 dismissible, enabled, sort_order, created_at, updated_at)
            values
                (#{id}, #{label}, #{body}, #{actionType}, #{actionRef}, #{expiresAt},
                 #{dismissible}, #{enabled}, #{sortOrder}, #{createdAt}, #{updatedAt})
            on conflict (id) do update set
                label = excluded.label,
                body = excluded.body,
                action_type = excluded.action_type,
                action_ref = excluded.action_ref,
                expires_at = excluded.expires_at,
                dismissible = excluded.dismissible,
                enabled = excluded.enabled,
                sort_order = excluded.sort_order,
                updated_at = excluded.updated_at
            """)
    int upsert(AnnouncementEntity entity);

    @Delete("delete from portal_announcement where id = #{id}")
    int deleteById(@Param("id") String id);
}
