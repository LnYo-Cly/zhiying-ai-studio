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

    /** Soft-cancel an in-flight/parked run; no-op if already terminal or waiting_user. */
    @Update("""
            update agent_run
            set status = 'cancelled',
                finished_at = #{finishedAt},
                error_code = 'USER_CANCELLED',
                error_message = #{errorMessage}
            where id = #{id} and user_id = #{userId}
              and status in ('running', 'queued', 'waiting_approval', 'waiting_async')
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
              and status in ('running', 'queued', 'waiting_user', 'waiting_approval', 'waiting_async')
            order by started_at desc
            limit 1
            """)
    AgentRunEntity findLatestOpenBySession(@Param("sessionId") String sessionId,
                                           @Param("userId") String userId);

    /**
     * Close a parked wait run exactly once. The {@code status=#{expectedStatus}}
     * guard is the delivery fence: a concurrent duplicate blocks on the row lock,
     * then sees 0 rows and replays the committed outcome instead of re-running
     * side effects.
     */
    @Update("""
            update agent_run
            set status = 'succeeded',
                result_json = cast(#{resultJson} as jsonb),
                finished_at = #{finishedAt}
            where id = #{id} and user_id = #{userId}
              and status = #{expectedStatus}
            """)
    int closeWaitingRun(@Param("id") String id,
                        @Param("userId") String userId,
                        @Param("expectedStatus") String expectedStatus,
                        @Param("resultJson") String resultJson,
                        @Param("finishedAt") java.time.Instant finishedAt);

    /** The run parked on a specific durable wait (result_json carries waitId). */
    @Select("""
            select id, session_id as sessionId, user_id as userId, status, trigger_kind as triggerKind,
                   request_json as requestJson, result_json as resultJson, error_code as errorCode,
                   error_message as errorMessage, started_at as startedAt, finished_at as finishedAt
            from agent_run
            where session_id = #{sessionId} and user_id = #{userId}
              and result_json ->> 'waitId' = #{waitId}
            order by started_at desc
            limit 1
            """)
    AgentRunEntity findByWaitId(@Param("sessionId") String sessionId,
                                @Param("userId") String userId,
                                @Param("waitId") String waitId);

    /** Parked/stale runs of one status older than the grace cutoff (zombie sweeper). */
    @Select("""
            select id, session_id as sessionId, user_id as userId, status, trigger_kind as triggerKind,
                   request_json as requestJson, result_json as resultJson, error_code as errorCode,
                   error_message as errorMessage, started_at as startedAt, finished_at as finishedAt
            from agent_run
            where status = #{status} and started_at < #{before}
            order by started_at
            limit #{limit}
            """)
    java.util.List<AgentRunEntity> findStaleByStatus(@Param("status") String status,
                                                     @Param("before") java.time.Instant before,
                                                     @Param("limit") int limit);

    /** Stale resumable runs (queued/running) of one trigger kind older than the grace cutoff. */
    @Select("""
            select id, session_id as sessionId, user_id as userId, status, trigger_kind as triggerKind,
                   request_json as requestJson, result_json as resultJson, error_code as errorCode,
                   error_message as errorMessage, started_at as startedAt, finished_at as finishedAt
            from agent_run
            where status in ('queued', 'running') and trigger_kind = #{triggerKind}
              and started_at < #{before}
            order by started_at
            limit #{limit}
            """)
    java.util.List<AgentRunEntity> findStaleRunnableByTrigger(@Param("triggerKind") String triggerKind,
                                                              @Param("before") java.time.Instant before,
                                                              @Param("limit") int limit);

    /**
     * CAS claim for one sweeper re-drive. The {@code redriveAt} stamp makes a duplicate
     * sweep (or a second sweeper that already selected the row) a no-op; the staleness
     * comparison re-arms the claim after the grace window, so a crash between claiming
     * and running the turn is retried instead of stranding the run forever.
     */
    @Update("""
            update agent_run
            set status = 'running',
                result_json = coalesce(result_json, '{}'::jsonb) || jsonb_build_object('redriveAt', #{redriveAtEpochMs})
            where id = #{id} and user_id = #{userId}
              and status in ('queued', 'running')
              and (result_json ->> 'redriveAt' is null
                   or (result_json ->> 'redriveAt')::bigint < #{staleBeforeEpochMs})
            """)
    int claimStaleRedrive(@Param("id") String id,
                          @Param("userId") String userId,
                          @Param("redriveAtEpochMs") long redriveAtEpochMs,
                          @Param("staleBeforeEpochMs") long staleBeforeEpochMs);

    /** 跨用户待审批队列（P2 admin）：某状态全部 run，最早优先，分页。 */
    @Select("""
            select id, session_id as sessionId, user_id as userId, status, trigger_kind as triggerKind,
                   request_json as requestJson, result_json as resultJson, error_code as errorCode,
                   error_message as errorMessage, started_at as startedAt, finished_at as finishedAt
            from agent_run
            where status = #{status}
            order by started_at
            limit #{limit} offset #{offset}
            """)
    java.util.List<AgentRunEntity> listByStatus(@Param("status") String status,
                                                @Param("offset") int offset,
                                                @Param("limit") int limit);

    @Select("select count(*) from agent_run where status = #{status}")
    long countByStatus(@Param("status") String status);
}
