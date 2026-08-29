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

    @Select("""
            select c.id, c.project_id as projectId, c.author_user_id as authorUserId,
                   u.display_name as authorName, c.node_id as nodeId,
                   c.canvas_x as canvasX, c.canvas_y as canvasY, c.body,
                   c.resolved_at as resolvedAt, c.created_at as createdAt
            from canvas_comment c
            join identity_user u on u.id = c.author_user_id
            where c.project_id = #{projectId}
            order by c.created_at desc
            limit 200
            """)
    List<CanvasCommentRepository.Item> listByProject(@Param("projectId") String projectId);

    @Insert("""
            insert into canvas_comment (id, project_id, author_user_id, node_id, canvas_x, canvas_y, body, created_at)
            values (#{id}, #{projectId}, #{authorUserId}, #{nodeId}, #{canvasX}, #{canvasY}, #{body}, now())
            """)
    int insert(@Param("id") String id, @Param("projectId") String projectId, @Param("authorUserId") String authorUserId,
               @Param("nodeId") String nodeId, @Param("canvasX") double canvasX, @Param("canvasY") double canvasY,
               @Param("body") String body);

    @Update("update canvas_comment set resolved_at = #{resolvedAt} where project_id = #{projectId} and id = #{commentId} and resolved_at is null")
    int markResolved(@Param("projectId") String projectId, @Param("commentId") String commentId, @Param("resolvedAt") Instant resolvedAt);
}
