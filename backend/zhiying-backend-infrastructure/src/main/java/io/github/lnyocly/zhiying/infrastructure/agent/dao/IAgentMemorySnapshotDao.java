package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.time.Instant;

/**
 * {@code agent_memory_snapshot}：每次成功压缩写一行（Y3-PR2 §3.3）。
 *
 * <p>它<strong>不是</strong>模型上下文：运行态 SSoT 仍是
 * {@code ai4j_agent_session.snapshot_json}。这张表只服务于「用户能看到压了什么、什么时候压的」
 * 与排障，两者不一致时以 ai4j 快照为准。
 */
@Mapper
public interface IAgentMemorySnapshotDao {

    @Insert("""
            insert into agent_memory_snapshot(id, session_id, user_id, snapshot_json, summary, created_at)
            values (#{id}, #{sessionId}, #{userId}, cast(#{snapshotJson} as jsonb), #{summary}, #{createdAt})
            """)
    int insert(@Param("id") String id,
               @Param("sessionId") String sessionId,
               @Param("userId") String userId,
               @Param("snapshotJson") String snapshotJson,
               @Param("summary") String summary,
               @Param("createdAt") Instant createdAt);
}
