package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Mapper
public interface IAgentTraceSpanDao {

    @Insert("""
            insert into agent_trace_span(
              trace_id, span_id, parent_span_id, run_id, session_id, user_id,
              name, type, status, error, start_ms, end_ms, attributes, events, metrics, created_at
            ) values (
              #{traceId}, #{spanId}, #{parentSpanId}, #{runId}, #{sessionId}, #{userId},
              #{name}, #{type}, #{status}, #{error}, #{startMs}, #{endMs},
              cast(#{attributesJson} as jsonb), cast(#{eventsJson} as jsonb), cast(#{metricsJson} as jsonb), #{createdAt}
            )
            """)
    int insert(Map<String, Object> row);

    @Select("select user_id as \"userId\" from agent_session where ai4j_session_id = #{ai4jSessionId} limit 1")
    String findUserIdByAi4jSession(@Param("ai4jSessionId") String ai4jSessionId);

    @Select("""
            <script>
            select t.trace_id as "traceId",
                   coalesce(t.run_id, r.id) as "runId",
                   coalesce(t.session_id, r.session_id) as "sessionId",
                   coalesce(t.user_id, r.user_id) as "userId",
                   coalesce(t.name, 'agent.run') as "name",
                   case
                     when r.status = 'failed' then 'ERROR'
                     when r.status = 'cancelled' then 'CANCELED'
                     when t.status = 'ERROR' or (t.error is not null and t.error &lt;&gt; '') then 'ERROR'
                     when r.status = 'waiting_user' then 'WAITING_USER'
                     when r.status = 'waiting_approval' then 'WAITING_APPROVAL'
                    when r.status = 'waiting_async' then 'WAITING_ASYNC'
                     else coalesce(t.status, 'OK')
                   end as "status",
                   coalesce(nullif(t.error, ''), r.error_message) as "error",
                   coalesce(t.start_ms, (extract(epoch from r.started_at) * 1000)::bigint) as "startMs",
                   case
                     when t.end_ms is not null and t.start_ms is not null then (t.end_ms - t.start_ms)
                     when r.finished_at is not null and r.started_at is not null
                       then (extract(epoch from (r.finished_at - r.started_at)) * 1000)::bigint
                     else null
                   end as "durationMs",
                   coalesce((select count(*) from agent_trace_span c where c.trace_id = t.trace_id), 0) as "spanCount"
            from agent_trace_span t
            left join agent_run r on r.id = t.run_id
            where t.parent_span_id is null
            <if test="userId != null and userId != ''">and coalesce(t.user_id, r.user_id) = #{userId}</if>
            <if test="sessionId != null and sessionId != ''">and coalesce(t.session_id, r.session_id) = #{sessionId}</if>
            <if test="runId != null and runId != ''">and coalesce(t.run_id, r.id) = #{runId}</if>
            <if test="status != null and status != ''">
              and (
                case
                  when r.status = 'failed' then 'ERROR'
                  when r.status = 'cancelled' then 'CANCELED'
                  when t.status = 'ERROR' or (t.error is not null and t.error &lt;&gt; '') then 'ERROR'
                  when r.status = 'waiting_user' then 'WAITING_USER'
                  when r.status = 'waiting_approval' then 'WAITING_APPROVAL'
                  when r.status = 'waiting_async' then 'WAITING_ASYNC'
                  else coalesce(t.status, 'OK')
                end
              ) = #{status}
            </if>
            <if test="errorOnly">
              and (
                r.status = 'failed'
                or t.status = 'ERROR'
                or (t.error is not null and t.error &lt;&gt; '')
              )
            </if>
            <if test="fromMs != null">and coalesce(t.start_ms, (extract(epoch from r.started_at) * 1000)::bigint) &gt;= #{fromMs}</if>
            <if test="toMs != null">and coalesce(t.start_ms, (extract(epoch from r.started_at) * 1000)::bigint) &lt;= #{toMs}</if>
            union all
            select r.id as "traceId",
                   r.id as "runId",
                   r.session_id as "sessionId",
                   r.user_id as "userId",
                   'agent.run' as "name",
                   'ERROR' as "status",
                   r.error_message as "error",
                   (extract(epoch from r.started_at) * 1000)::bigint as "startMs",
                   case when r.finished_at is not null
                     then (extract(epoch from (r.finished_at - r.started_at)) * 1000)::bigint
                     else null end as "durationMs",
                   0 as "spanCount"
            from agent_run r
            where r.status = 'failed'
              and not exists (select 1 from agent_trace_span s where s.run_id = r.id)
            <if test="userId != null and userId != ''">and r.user_id = #{userId}</if>
            <if test="sessionId != null and sessionId != ''">and r.session_id = #{sessionId}</if>
            <if test="runId != null and runId != ''">and r.id = #{runId}</if>
            <if test="status != null and status != '' and status != 'ERROR'">and false</if>
            <if test="fromMs != null">and (extract(epoch from r.started_at) * 1000)::bigint &gt;= #{fromMs}</if>
            <if test="toMs != null">and (extract(epoch from r.started_at) * 1000)::bigint &lt;= #{toMs}</if>
            order by "startMs" desc nulls last
            limit #{limit} offset #{offset}
            </script>
            """)
    List<Map<String, Object>> listRoots(@Param("userId") String userId, @Param("sessionId") String sessionId,
                                        @Param("runId") String runId, @Param("status") String status,
                                        @Param("errorOnly") boolean errorOnly,
                                        @Param("fromMs") Long fromMs, @Param("toMs") Long toMs,
                                        @Param("offset") int offset, @Param("limit") int limit);

    @Select("""
            <script>
            select (
              select count(*) from agent_trace_span t
              left join agent_run r on r.id = t.run_id
              where t.parent_span_id is null
              <if test="userId != null and userId != ''">and coalesce(t.user_id, r.user_id) = #{userId}</if>
              <if test="sessionId != null and sessionId != ''">and coalesce(t.session_id, r.session_id) = #{sessionId}</if>
              <if test="runId != null and runId != ''">and coalesce(t.run_id, r.id) = #{runId}</if>
              <if test="status != null and status != ''">
                and (
                  case
                    when r.status = 'failed' then 'ERROR'
                    when r.status = 'cancelled' then 'CANCELED'
                    when t.status = 'ERROR' or (t.error is not null and t.error &lt;&gt; '') then 'ERROR'
                    when r.status = 'waiting_user' then 'WAITING_USER'
                    when r.status = 'waiting_approval' then 'WAITING_APPROVAL'
                    when r.status = 'waiting_async' then 'WAITING_ASYNC'
                    else coalesce(t.status, 'OK')
                  end
                ) = #{status}
              </if>
              <if test="errorOnly">
                and (
                  r.status = 'failed'
                  or t.status = 'ERROR'
                  or (t.error is not null and t.error &lt;&gt; '')
                )
              </if>
              <if test="fromMs != null">and coalesce(t.start_ms, (extract(epoch from r.started_at) * 1000)::bigint) &gt;= #{fromMs}</if>
              <if test="toMs != null">and coalesce(t.start_ms, (extract(epoch from r.started_at) * 1000)::bigint) &lt;= #{toMs}</if>
            ) + (
              select count(*) from agent_run r
              where r.status = 'failed'
                and not exists (select 1 from agent_trace_span s where s.run_id = r.id)
              <if test="userId != null and userId != ''">and r.user_id = #{userId}</if>
              <if test="sessionId != null and sessionId != ''">and r.session_id = #{sessionId}</if>
              <if test="runId != null and runId != ''">and r.id = #{runId}</if>
              <if test="status != null and status != '' and status != 'ERROR'">and false</if>
              <if test="fromMs != null">and (extract(epoch from r.started_at) * 1000)::bigint &gt;= #{fromMs}</if>
              <if test="toMs != null">and (extract(epoch from r.started_at) * 1000)::bigint &lt;= #{toMs}</if>
            )
            </script>
            """)
    long countRoots(@Param("userId") String userId, @Param("sessionId") String sessionId,
                    @Param("runId") String runId, @Param("status") String status,
                    @Param("errorOnly") boolean errorOnly,
                    @Param("fromMs") Long fromMs, @Param("toMs") Long toMs);

    @Select("""
            select span_id as "spanId", parent_span_id as "parentSpanId", run_id as "runId",
                   session_id as "sessionId", user_id as "userId", trace_id as "traceId",
                   name, type, status, error, start_ms as "startMs", end_ms as "endMs",
                   (end_ms - start_ms) as "durationMs",
                   attributes::text as "attributesJson", events::text as "eventsJson", metrics::text as "metricsJson"
            from agent_trace_span
            where trace_id = #{traceId}
            order by start_ms asc, id asc
            """)
    List<Map<String, Object>> findByTraceId(@Param("traceId") String traceId);

    @Select("""
            select
              (
                select count(*) from agent_trace_span t
                where t.parent_span_id is null
                  and t.start_ms >= #{fromMs} and t.start_ms <= #{toMs}
              ) + (
                select count(*) from agent_run r
                where r.status = 'failed'
                  and not exists (select 1 from agent_trace_span s where s.run_id = r.id)
                  and (extract(epoch from r.started_at) * 1000)::bigint >= #{fromMs}
                  and (extract(epoch from r.started_at) * 1000)::bigint <= #{toMs}
              ) as "traces",
              (
                select count(*) from agent_trace_span t
                left join agent_run r on r.id = t.run_id
                where t.parent_span_id is null
                  and t.start_ms >= #{fromMs} and t.start_ms <= #{toMs}
                  and (
                    r.status = 'failed'
                    or t.status = 'ERROR'
                    or (t.error is not null and t.error <> '')
                  )
              ) + (
                select count(*) from agent_run r
                where r.status = 'failed'
                  and not exists (select 1 from agent_trace_span s where s.run_id = r.id)
                  and (extract(epoch from r.started_at) * 1000)::bigint >= #{fromMs}
                  and (extract(epoch from r.started_at) * 1000)::bigint <= #{toMs}
              ) as "errorTraces",
              coalesce((
                select percentile_cont(0.95) within group (order by (t.end_ms - t.start_ms))
                from agent_trace_span t
                where t.parent_span_id is null
                  and t.start_ms >= #{fromMs} and t.start_ms <= #{toMs}
                  and t.end_ms is not null
              ), 0) as "p95DurationMs",
              coalesce((
                select sum((t.metrics ->> 'promptTokens')::bigint)
                from agent_trace_span t
                where t.parent_span_id is null
                  and t.start_ms >= #{fromMs} and t.start_ms <= #{toMs}
              ), 0) as "totalPromptTokens",
              coalesce((
                select sum((t.metrics ->> 'completionTokens')::bigint)
                from agent_trace_span t
                where t.parent_span_id is null
                  and t.start_ms >= #{fromMs} and t.start_ms <= #{toMs}
              ), 0) as "totalCompletionTokens",
              coalesce((
                select sum((t.metrics ->> 'totalCost')::double precision)
                from agent_trace_span t
                where t.parent_span_id is null
                  and t.start_ms >= #{fromMs} and t.start_ms <= #{toMs}
              ), 0) as "totalCost",
              (
                select max(t.metrics ->> 'currency')
                from agent_trace_span t
                where t.parent_span_id is null
                  and t.start_ms >= #{fromMs} and t.start_ms <= #{toMs}
              ) as "currency"
            """)
    Map<String, Object> summarizeRoots(@Param("fromMs") long fromMs, @Param("toMs") long toMs);
}
