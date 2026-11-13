package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentMessageEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface IAgentMessageDao {

    @Insert("""
            insert into agent_message(
              id, session_id, user_id, role, content_json, parts_json, token_input, token_output,
              cache_read_tokens, cache_creation_tokens, reasoning_tokens, created_at
            ) values (
              #{id}, #{sessionId}, #{userId}, #{role}, cast(#{contentJson} as jsonb),
              cast(#{partsJson} as jsonb), #{tokenInput}, #{tokenOutput},
              #{cacheReadTokens}, #{cacheCreationTokens}, #{reasoningTokens}, #{createdAt}
            )
            """)
    int insert(AgentMessageEntity entity);

    @Select("""
            select id, session_id as sessionId, user_id as userId, role,
                   content_json as contentJson, parts_json as partsJson,
                   token_input as tokenInput, token_output as tokenOutput,
                   cache_read_tokens as cacheReadTokens, cache_creation_tokens as cacheCreationTokens,
                   reasoning_tokens as reasoningTokens,
                   created_at as createdAt
            from agent_message
            where session_id = #{sessionId} and user_id = #{userId}
            order by created_at asc
            """)
    List<AgentMessageEntity> listBySession(@Param("sessionId") String sessionId, @Param("userId") String userId);

    /**
     * 上一回合实测的输入量（provider 报告的 {@code token_input}），作为压缩估算基线
     * （Y3-PR2 §3.1）。新会话没有 assistant 消息时返回 null，调用方退回纯字符估算。
     */
    @Select("""
            select token_input from agent_message
            where session_id = #{sessionId} and role = 'assistant' and token_input is not null
            order by created_at desc limit 1
            """)
    Integer lastAssistantTokenInput(@Param("sessionId") String sessionId);
}
