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
            insert into agent_run(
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
            update agent_run
            set status = #{status},
                result_json = cast(#{resultJson} as jsonb),
                error_code = #{errorCode},
                error_message = #{errorMessage},
                finished_at = #{finishedAt}
            where id = #{id} and user_id = #{userId}
              and status not in ('succeeded', 'failed', 'cancelled')
            """)
    int finish(AgentRunEntity entity);

    /** Soft-cancel an in-flight run; no-op if already terminal/waiting_user. */
    @Update("""
            update agent_run
            set status = 'cancelled',
                finished_at = #{finishedAt},
                error_code = 'USER_CANCELLED',
                error_message = #{errorMessage}
            where id = #{id} and user_id = #{userId}
              and status in ('running', 'queued')
            """)
    int cancelIfActive(@Param("id") String id,
                       @Param("userId") String userId,
                       @Param("finishedAt") java.time.Instant finishedAt,
                       @Param("errorMessage") String errorMessage);

    @Select("""
            select id, session_id as sessionId, user_id as userId, status, trigger_kind as triggerKind,
                   request_json as requestJson, result_json as resultJson, error_code as errorCode,
                   error_message as errorMessage, started_at as startedAt, finished_at as finishedAt
            from agent_run
            where id = #{id}
            """)
    AgentRunEntity findById(@Param("id") String id);

    @Select("""
            select id, session_id as sessionId, user_id as userId, status, trigger_kind as triggerKind,
                   request_json as requestJson, result_json as resultJson, error_code as errorCode,
                   error_message as errorMessage, started_at as startedAt, finished_at as finishedAt
            from agent_run
            where session_id = #{sessionId} and user_id = #{userId}
              and status in ('running', 'queued', 'waiting_user')
            order by started_at desc
            limit 1
            """)
    AgentRunEntity findLatestOpenBySession(@Param("sessionId") String sessionId,
                                           @Param("userId") String userId);
}
