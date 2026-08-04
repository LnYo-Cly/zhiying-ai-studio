package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentRunEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface IAgentRunDao {

    @Insert("""
            insert into zy_agent_runs(
              id, session_id, user_id, status, trigger_kind, request_json, result_json,
              error_code, error_message, started_at, finished_at
            ) values (
              #{id}, #{sessionId}, #{userId}, #{status}, #{triggerKind},
              cast(#{requestJson} as jsonb), cast(#{resultJson} as jsonb),
              #{errorCode}, #{errorMessage}, #{startedAt}, #{finishedAt}
            )
            """)
    int insert(AgentRunEntity entity);

    @Update("""
            update zy_agent_runs
            set status = #{status},
                result_json = cast(#{resultJson} as jsonb),
                error_code = #{errorCode},
                error_message = #{errorMessage},
                finished_at = #{finishedAt}
            where id = #{id} and user_id = #{userId}
            """)
    int finish(AgentRunEntity entity);

    @Select("""
            select id, session_id as sessionId, user_id as userId, status, trigger_kind as triggerKind,
                   request_json as requestJson, result_json as resultJson, error_code as errorCode,
                   error_message as errorMessage, started_at as startedAt, finished_at as finishedAt
            from zy_agent_runs
            where id = #{id}
            """)
    AgentRunEntity findById(@Param("id") String id);
}
