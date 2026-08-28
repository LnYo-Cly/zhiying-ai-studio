package io.github.lnyocly.zhiying.infrastructure.identity.dao;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.NotificationRepository;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface INotificationDao {

    @Insert("""
            insert into user_notification (id, user_id, type, title, body, project_id, created_at)
            values (#{id}, #{userId}, #{type}, #{title}, #{body}, #{projectId}, now())
            """)
    int insert(@Param("id") String id, @Param("userId") String userId, @Param("type") String type,
               @Param("title") String title, @Param("body") String body, @Param("projectId") String projectId);

    @Select("""
            select id, type, title, body, project_id as projectId, read_at as readAt, created_at as createdAt
            from user_notification
            where user_id = #{userId}
            order by created_at desc
            limit #{limit}
            """)
    List<NotificationRepository.Item> listRecent(@Param("userId") String userId, @Param("limit") int limit);

    @Update("update user_notification set read_at = #{readAt} where user_id = #{userId} and id = #{id} and read_at is null")
    int markRead(@Param("userId") String userId, @Param("id") String id, @Param("readAt") Instant readAt);

    @Update("update user_notification set read_at = #{readAt} where user_id = #{userId} and read_at is null")
    int markAllRead(@Param("userId") String userId, @Param("readAt") Instant readAt);
}
