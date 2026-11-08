package io.github.lnyocly.zhiying.infrastructure.studio.dao;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CanvasCommentRepository;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface ICanvasCommentDao {

    String COLUMNS = """
            c.id, c.project_id as projectId, c.author_user_id as authorUserId,
            u.display_name as authorName, c.parent_id as parentId, c.node_id as nodeId,
            c.canvas_x as canvasX, c.canvas_y as canvasY, c.body,
            c.resolved_at as resolvedAt, c.resolved_by_user_id as resolvedByUserId,
            c.assignee_user_id as assigneeUserId, au.display_name as assigneeName,
            ru.display_name as resolvedByName, c.created_at as createdAt
            """;

    @Select("""
            select
            """ + COLUMNS + """
            from canvas_comment c
            join identity_user u on u.id = c.author_user_id
            left join identity_user au on au.id = c.assignee_user_id
            left join identity_user ru on ru.id = c.resolved_by_user_id
            where c.project_id = #{projectId}
            order by coalesce(c.parent_id, c.id),
                     case when c.parent_id is null then 0 else 1 end,
                     c.created_at desc
            limit 200
            """)
    List<CanvasCommentRepository.Item> listByProject(@Param("projectId") String projectId);

    @Select("""
            select
            """ + COLUMNS + """
            from canvas_comment c
            join identity_user u on u.id = c.author_user_id
            left join identity_user au on au.id = c.assignee_user_id
            left join identity_user ru on ru.id = c.resolved_by_user_id
            where c.project_id = #{projectId} and c.id = #{commentId}
            """)
    CanvasCommentRepository.Item findById(@Param("projectId") String projectId,
                                          @Param("commentId") String commentId);

    @Insert("""
            insert into canvas_comment (id, project_id, author_user_id, node_id, canvas_x, canvas_y, body,
                                        parent_id, assignee_user_id, created_at)
            values (#{id}, #{projectId}, #{authorUserId}, #{nodeId}, #{canvasX}, #{canvasY}, #{body},
                    #{parentId}, #{assigneeUserId}, now())
            """)
    int insert(@Param("id") String id, @Param("projectId") String projectId, @Param("authorUserId") String authorUserId,
               @Param("nodeId") String nodeId, @Param("canvasX") double canvasX, @Param("canvasY") double canvasY,
               @Param("body") String body, @Param("parentId") String parentId,
               @Param("assigneeUserId") String assigneeUserId);

    @Update("""
            update canvas_comment set assignee_user_id = #{assigneeUserId}
            where project_id = #{projectId} and id = #{commentId} and parent_id is null
            """)
    int updateAssignee(@Param("projectId") String projectId, @Param("commentId") String commentId,
                       @Param("assigneeUserId") String assigneeUserId);

    @Update("""
            update canvas_comment set resolved_at = #{resolvedAt}, resolved_by_user_id = #{resolvedByUserId}
            where project_id = #{projectId} and id = #{commentId} and parent_id is null and resolved_at is null
            """)
    int markResolved(@Param("projectId") String projectId, @Param("commentId") String commentId,
                     @Param("resolvedAt") Instant resolvedAt, @Param("resolvedByUserId") String resolvedByUserId);

    @Update("""
            update canvas_comment set resolved_at = null, resolved_by_user_id = null
            where project_id = #{projectId} and id = #{commentId} and parent_id is null and resolved_at is not null
            """)
    int reopen(@Param("projectId") String projectId, @Param("commentId") String commentId);
}
