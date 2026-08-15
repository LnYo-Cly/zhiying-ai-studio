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
              id, session_id, user_id, role, content_json, parts_json, token_input, token_output, created_at
            ) values (
              #{id}, #{sessionId}, #{userId}, #{role}, cast(#{contentJson} as jsonb),
              cast(#{partsJson} as jsonb), #{tokenInput}, #{tokenOutput}, #{createdAt}
            )
            """)
    int insert(AgentMessageEntity entity);

    @Select("""
            select id, session_id as sessionId, user_id as userId, role,
                   content_json as contentJson, parts_json as partsJson,
                   token_input as tokenInput, token_output as tokenOutput,
                   created_at as createdAt
            from agent_message
            where session_id = #{sessionId} and user_id = #{userId}
            order by created_at asc
            """)
    List<AgentMessageEntity> listBySession(@Param("sessionId") String sessionId, @Param("userId") String userId);
}
