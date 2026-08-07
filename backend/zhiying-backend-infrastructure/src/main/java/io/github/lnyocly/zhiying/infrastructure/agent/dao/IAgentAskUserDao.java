package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentAskUserEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface IAgentAskUserDao {

    @Insert("""
            insert into agent_user_question(
              id, run_id, session_id, user_id, request_json, answer_json, status, created_at, answered_at
            ) values (
              #{id}, #{runId}, #{sessionId}, #{userId}, cast(#{requestJson} as jsonb),
              cast(#{answerJson} as jsonb), #{status}, #{createdAt}, #{answeredAt}
            )
            """)
    int insert(AgentAskUserEntity entity);

    @Select("""
            select id, run_id as runId, session_id as sessionId, user_id as userId,
                   request_json as requestJson, answer_json as answerJson, status,
                   created_at as createdAt, answered_at as answeredAt
            from agent_user_question
            where id = #{id}
            """)
    AgentAskUserEntity findById(@Param("id") String id);

    @Update("""
            update agent_user_question
            set answer_json = cast(#{answerJson} as jsonb),
                status = #{status},
                answered_at = #{answeredAt}
            where id = #{id} and user_id = #{userId} and status = 'pending'
            """)
    int answer(AgentAskUserEntity entity);

    @Select("""
            select id, run_id as runId, session_id as sessionId, user_id as userId,
                   request_json as requestJson, answer_json as answerJson, status,
                   created_at as createdAt, answered_at as answeredAt
            from agent_user_question
            where run_id = #{runId} and user_id = #{userId} and status = 'pending'
            order by created_at desc
            limit 1
            """)
    AgentAskUserEntity findPendingByRunId(@Param("runId") String runId, @Param("userId") String userId);

    @Select("""
            select id, run_id as runId, session_id as sessionId, user_id as userId,
                   request_json as requestJson, answer_json as answerJson, status,
                   created_at as createdAt, answered_at as answeredAt
            from agent_user_question
            where session_id = #{sessionId} and user_id = #{userId} and status = 'pending'
            order by created_at desc
            """)
    java.util.List<AgentAskUserEntity> listPendingBySession(@Param("sessionId") String sessionId, @Param("userId") String userId);
}
