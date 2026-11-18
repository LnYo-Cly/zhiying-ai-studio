package io.github.lnyocly.zhiying.infrastructure.studio.dao;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ICollabOpLogDao {

    @Insert("""
            <script>
            insert into workspace_op_log (workspace_id, seq, actor_id, op)
            values
            <foreach collection="opJsons" item="op" index="idx" separator=",">
                (#{workspaceId}, #{fromSeq} + #{idx} + 1, #{actorId}, cast(#{op} as jsonb))
            </foreach>
            </script>
            """)
    int appendBatch(@Param("workspaceId") String workspaceId,
                    @Param("fromSeq") long fromSeq,
                    @Param("actorId") String actorId,
                    @Param("opJsons") List<String> opJsons);

    @Select("""
            select seq, actor_id as actorId, op::text as opJson
            from workspace_op_log
            where workspace_id = #{workspaceId} and seq > #{afterSeq}
            order by seq
            limit #{limit}
            """)
    List<CollabOpLogRepository.OpLogEntry> listSince(
            @Param("workspaceId") String workspaceId,
            @Param("afterSeq") long afterSeq,
            @Param("limit") int limit);

    @Select("select count(*) from workspace_op_log where workspace_id = #{workspaceId} and seq > #{afterSeq}")
    long countSince(@Param("workspaceId") String workspaceId, @Param("afterSeq") long afterSeq);

    @Select("""
            select seq, actor_id as actorId, op::text as opJson, created_at as createdAt
            from workspace_op_log
            where workspace_id = #{workspaceId}
            order by seq desc
            limit #{limit}
            """)
    List<CollabOpLogRepository.TimedOpLogEntry> listRecent(
            @Param("workspaceId") String workspaceId,
            @Param("limit") int limit);
}
