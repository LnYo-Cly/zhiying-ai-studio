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

    /**
     * 原子幂等写入新建任务：按 {@code (project_id, idempotency_key)} 唯一约束冲突即跳过，
     * 返回 0 表示并发请求已抢先占位，且不触发唯一约束异常（不污染外层 PostgreSQL 事务）。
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
            on conflict (project_id, idempotency_key) do nothing
            """)
    int insertIfAbsent(GenerationTaskPO entity);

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

    /**
     * Admin 列表：projectId/status/origin 可选筛选 + offset 分页。origin 按幂等键
     * 前缀判定（agent_/replay_），与 {@code GenerationTaskKeys} 同规则；status 传
     * active 表示 queued/submitted/running 组。
     */
    @Select("""
            <script>
            select
            """ + COLUMNS + """
            from generation_task
            <where>
              <if test="projectId != null and projectId != ''">and project_id = #{projectId}</if>
              <if test="status == 'active'">and status in ('queued', 'submitted', 'running')</if>
              <if test="status != null and status != '' and status != 'active'">and status = #{status}</if>
              <if test="origin == 'agent'">and strpos(idempotency_key, 'agent_') = 1</if>
              <if test="origin == 'replay'">and strpos(idempotency_key, 'replay_') = 1</if>
              <if test="origin == 'api'">and strpos(idempotency_key, 'agent_') != 1 and strpos(idempotency_key, 'replay_') != 1</if>
            </where>
            order by created_at desc, task_id desc
            limit #{limit} offset #{offset}
            </script>
            """)
    List<GenerationTaskPO> listAdmin(@Param("offset") int offset, @Param("limit") int limit,
                                     @Param("projectId") String projectId, @Param("status") String status,
                                     @Param("origin") String origin);

    @Select("""
            <script>
            select count(*)
            from generation_task
            <where>
              <if test="projectId != null and projectId != ''">and project_id = #{projectId}</if>
              <if test="status == 'active'">and status in ('queued', 'submitted', 'running')</if>
              <if test="status != null and status != '' and status != 'active'">and status = #{status}</if>
              <if test="origin == 'agent'">and strpos(idempotency_key, 'agent_') = 1</if>
              <if test="origin == 'replay'">and strpos(idempotency_key, 'replay_') = 1</if>
              <if test="origin == 'api'">and strpos(idempotency_key, 'agent_') != 1 and strpos(idempotency_key, 'replay_') != 1</if>
            </where>
            </script>
            """)
    long countAdmin(@Param("projectId") String projectId, @Param("status") String status,
                    @Param("origin") String origin);

    /**
     * Episode 归组：同一 project 下幂等键含 {@code agent_ep{N}:} 的全部行（含重放，
     * 重放键保留原键故仍命中）。按创建时间升序，调用方折叠 shotId 取最新终态。
     */
    @Select("""
            select
            """ + COLUMNS + """
            from generation_task
            where project_id = #{projectId}
              and strpos(idempotency_key, #{needle}) > 0
            order by created_at asc, task_id asc
            limit #{limit}
            """)
    List<GenerationTaskPO> listByIntentNeedle(@Param("projectId") String projectId,
                                               @Param("needle") String needle,
                                               @Param("limit") int limit);

    /**
     * Episode 进度（P2）：每 project 下每个「逻辑生成意图」只取最新一行。
     * 逻辑意图 = 幂等键剥掉 agent_/replay_ 前缀（重放与原始行归一到同一意图），
     * 避免重放被算成第二颗镜。行内 shot_id 由完整幂等键派生，故需按剥离后的键去重。
     */
    @Select("""
            select * from (
              select distinct on (regexp_replace(idempotency_key, '^(agent_|replay_)+', ''))
              """ + COLUMNS + """
              from generation_task
              where project_id = #{projectId}
                and (strpos(idempotency_key, 'agent_ep') = 1
                     or strpos(idempotency_key, 'replay_agent_ep') = 1)
              order by regexp_replace(idempotency_key, '^(agent_|replay_)+', ''),
                       created_at desc, task_id desc
            ) t
            limit #{limit}
            """)
    List<GenerationTaskPO> listEpisodeShots(@Param("projectId") String projectId,
                                             @Param("limit") int limit);

    @org.apache.ibatis.annotations.Update("""
            update generation_task set status = 'cancelled', updated_at = #{now}, completed_at = #{now}
            where task_id = #{taskId} and status in ('queued', 'submitted', 'running')
            """)
    int cancel(@Param("taskId") String taskId, @Param("now") java.time.Instant now);

    /** 项目动态（C2）：项目下最近的生成任务，完成/更新时间倒序。 */
    @Select("""
            select
            """ + COLUMNS + """
            from generation_task
            where project_id = #{projectId}
            order by coalesce(completed_at, updated_at, created_at) desc, task_id desc
            limit #{limit}
            """)
    List<GenerationTaskPO> listByProject(@Param("projectId") String projectId, @Param("limit") int limit);
}
