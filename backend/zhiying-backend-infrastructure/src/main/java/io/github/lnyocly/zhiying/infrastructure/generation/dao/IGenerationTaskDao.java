package io.github.lnyocly.zhiying.infrastructure.generation.dao;

import io.github.lnyocly.zhiying.infrastructure.generation.dao.po.GenerationTaskPO;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface IGenerationTaskDao {

    String COLUMNS = """
            task_id as taskId, project_id as projectId, shot_id as shotId,
            idempotency_key as idempotencyKey, request_fingerprint as requestFingerprint, reuse_fingerprint as reuseFingerprint,
            request_payload as requestPayloadJson, owner_user_id as ownerUserId,
            model, status, candidate_count as candidateCount, provider_task_id as providerTaskId,
            candidates as candidatesJson, error_payload as errorJson,
            created_at as createdAt, updated_at as updatedAt, completed_at as completedAt,
            attempt_count as attemptCount, next_attempt_at as nextAttemptAt
            """;

    /**
     * Upsert: the poller re-saves the same task as it advances through statuses, and the
     * (project_id, idempotency_key) unique key already guards duplicate submissions.
     */
    @org.apache.ibatis.annotations.Insert("""
            insert into generation_task(
              task_id, project_id, shot_id, idempotency_key, request_fingerprint, reuse_fingerprint, request_payload,
              owner_user_id,
              model, status, candidate_count, provider_task_id, candidates, error_payload,
              created_at, updated_at, completed_at, attempt_count, next_attempt_at
            ) values (
              #{taskId}, #{projectId}, #{shotId}, #{idempotencyKey}, #{requestFingerprint}, #{reuseFingerprint},
              cast(#{requestPayloadJson} as jsonb), #{ownerUserId},
              #{model}, #{status}, #{candidateCount}, #{providerTaskId},
              cast(#{candidatesJson} as jsonb), cast(#{errorJson} as jsonb),
              #{createdAt}, #{updatedAt}, #{completedAt}, #{attemptCount}, #{nextAttemptAt}
            )
            -- request_payload is immutable; only progress columns move.
            -- Terminal rows are absorbing: a concurrent cancel/finish wins over a late worker write.
            on conflict (task_id) do update set
              status = excluded.status,
              provider_task_id = excluded.provider_task_id,
              candidates = excluded.candidates,
              error_payload = excluded.error_payload,
              updated_at = excluded.updated_at,
              completed_at = excluded.completed_at,
              attempt_count = excluded.attempt_count,
              next_attempt_at = excluded.next_attempt_at
            where generation_task.status not in ('succeeded', 'failed', 'cancelled')
            """)
    int upsert(GenerationTaskPO entity);

    @Select("select " + COLUMNS + " from generation_task where task_id = #{taskId}")
    GenerationTaskPO findById(@Param("taskId") String taskId);

    @Select("""
            select
            """ + COLUMNS + """
            from generation_task
            where project_id = #{projectId} and idempotency_key = #{idempotencyKey}
            """)
    GenerationTaskPO findByIdempotency(
            @Param("projectId") String projectId,
            @Param("idempotencyKey") String idempotencyKey
    );

    /** W4b 复用查询:同 project+user 内最近的、指纹命中的成功行。 */
    @Select("""
            select
            """ + COLUMNS + """
            from generation_task
            where project_id = #{projectId}
              and owner_user_id = #{ownerUserId}
              and status = 'succeeded'
              and reuse_fingerprint = #{reuseFingerprint}
            order by created_at desc, task_id desc
            limit 1
            """)
    GenerationTaskPO findReusable(
            @Param("projectId") String projectId,
            @Param("ownerUserId") String ownerUserId,
            @Param("reuseFingerprint") String reuseFingerprint
    );

    /** Oldest-first so a backlog drains in submission order. */
    @Select("""
            select
            """ + COLUMNS + """
            from generation_task
            where status in ('queued', 'submitted', 'running')
            order by updated_at asc
            limit #{limit}
            """)
    List<GenerationTaskPO> findPending(@Param("limit") int limit);

    /** 死信：持久化 error_payload.code 判定重试耗尽，不依赖当期重试上限配置。 */
    @Select("""
            select
            """ + COLUMNS + """
            from generation_task
            where status = 'failed'
              and error_payload ->> 'code' = 'generation_retry_exhausted'
            order by updated_at desc, task_id desc
            limit #{limit}
            """)
    List<GenerationTaskPO> listRetryExhausted(@Param("limit") int limit);

    @Select("""
            select
            """ + COLUMNS + """
            from generation_task
            order by created_at desc, task_id desc
            limit #{limit}
            """)
    List<GenerationTaskPO> listRecent(@Param("limit") int limit);

    @org.apache.ibatis.annotations.Update("""
            update generation_task set status = 'cancelled', updated_at = #{now}, completed_at = #{now}
            where task_id = #{taskId} and status in ('queued', 'submitted', 'running')
            """)
    int cancel(@Param("taskId") String taskId, @Param("now") java.time.Instant now);
}
