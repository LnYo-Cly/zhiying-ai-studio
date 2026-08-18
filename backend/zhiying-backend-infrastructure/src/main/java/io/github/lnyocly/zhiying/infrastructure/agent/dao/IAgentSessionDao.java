package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface IAgentSessionDao {

    @Select("""
            select id, user_id as userId, workspace_id as workspaceId, project_id as projectId, title, status,
                   provider_id as providerId, model_id as modelId, protocol, ai4j_session_id as ai4jSessionId,
                   metadata_json as metadataJson, last_message_at as lastMessageAt,
                   created_at as createdAt, updated_at as updatedAt
            from agent_session
            where user_id = #{userId} and workspace_id = #{workspaceId} and status = 'active'
            limit 1
            """)
    AgentSessionEntity findActive(@Param("userId") String userId, @Param("workspaceId") String workspaceId);

    @Select("""
            select id, user_id as userId, workspace_id as workspaceId, project_id as projectId, title, status,
                   provider_id as providerId, model_id as modelId, protocol, ai4j_session_id as ai4jSessionId,
                   metadata_json as metadataJson, last_message_at as lastMessageAt,
                   created_at as createdAt, updated_at as updatedAt
            from agent_session
            where id = #{id}
            """)
    AgentSessionEntity findById(@Param("id") String id);

    @Select("""
            select id, user_id as userId, workspace_id as workspaceId, project_id as projectId, title, status,
                   provider_id as providerId, model_id as modelId, protocol, ai4j_session_id as ai4jSessionId,
                   metadata_json as metadataJson, last_message_at as lastMessageAt,
                   created_at as createdAt, updated_at as updatedAt
            from agent_session
            where user_id = #{userId} and workspace_id = #{workspaceId}
            order by updated_at desc
            """)
    List<AgentSessionEntity> listByWorkspace(@Param("userId") String userId, @Param("workspaceId") String workspaceId);

    @Insert("""
            insert into agent_session(
              id, user_id, workspace_id, project_id, title, status, provider_id, model_id, protocol,
              ai4j_session_id, metadata_json, last_message_at, created_at, updated_at
            ) values (
              #{id}, #{userId}, #{workspaceId}, #{projectId}, #{title}, #{status}, #{providerId}, #{modelId}, #{protocol},
              #{ai4jSessionId}, cast(#{metadataJson} as jsonb), #{lastMessageAt}, #{createdAt}, #{updatedAt}
            )
            """)
    int insert(AgentSessionEntity entity);

    @Update("""
            update agent_session
            set status = #{status}, updated_at = #{updatedAt}
            where id = #{id} and user_id = #{userId}
            """)
    int updateStatus(@Param("id") String id, @Param("userId") String userId,
                     @Param("status") String status, @Param("updatedAt") java.time.Instant updatedAt);

    @Update("""
            update agent_session
            set title = #{title}, updated_at = #{updatedAt}
            where id = #{id} and user_id = #{userId}
            """)
    int updateTitle(@Param("id") String id, @Param("userId") String userId,
                    @Param("title") String title, @Param("updatedAt") java.time.Instant updatedAt);

    @Update("""
            update agent_session
            set ai4j_session_id = #{ai4jSessionId}, updated_at = #{updatedAt}
            where id = #{id} and user_id = #{userId}
            """)
    int updateAi4jSessionId(@Param("id") String id,
                            @Param("userId") String userId,
                            @Param("ai4jSessionId") String ai4jSessionId,
                            @Param("updatedAt") java.time.Instant updatedAt);

    @Update("""
            update agent_session
            set metadata_json = cast(#{metadataJson} as jsonb), updated_at = #{updatedAt}
            where id = #{id} and user_id = #{userId}
            """)
    int updateMetadataJson(@Param("id") String id,
                           @Param("userId") String userId,
                           @Param("metadataJson") String metadataJson,
                           @Param("updatedAt") java.time.Instant updatedAt);
}
