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
            select t.trace_id as "traceId", t.run_id as "runId", t.session_id as "sessionId",
                   t.user_id as "userId", t.name, t.status, t.error, t.start_ms as "startMs",
                   (t.end_ms - t.start_ms) as "durationMs",
                   (select count(*) from agent_trace_span c where c.trace_id = t.trace_id) as "spanCount"
            from agent_trace_span t
            where t.parent_span_id is null
            <if test="userId != null and userId != ''">and t.user_id = #{userId}</if>
            <if test="sessionId != null and sessionId != ''">and t.session_id = #{sessionId}</if>
            <if test="runId != null and runId != ''">and t.run_id = #{runId}</if>
            <if test="status != null and status != ''">and t.status = #{status}</if>
            <if test="errorOnly">and (t.status = 'ERROR' or t.error is not null)</if>
            <if test="fromMs != null">and t.start_ms &gt;= #{fromMs}</if>
            <if test="toMs != null">and t.start_ms &lt;= #{toMs}</if>
            order by t.start_ms desc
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
            select count(*) from agent_trace_span t
            where t.parent_span_id is null
            <if test="userId != null and userId != ''">and t.user_id = #{userId}</if>
            <if test="sessionId != null and sessionId != ''">and t.session_id = #{sessionId}</if>
            <if test="runId != null and runId != ''">and t.run_id = #{runId}</if>
            <if test="status != null and status != ''">and t.status = #{status}</if>
            <if test="errorOnly">and (t.status = 'ERROR' or t.error is not null)</if>
            <if test="fromMs != null">and t.start_ms &gt;= #{fromMs}</if>
            <if test="toMs != null">and t.start_ms &lt;= #{toMs}</if>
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
            select count(*) as "traces",
                   count(*) filter (where status = 'ERROR' or error is not null) as "errorTraces",
                   coalesce(percentile_cont(0.95) within group (order by (end_ms - start_ms)), 0) as "p95DurationMs",
                   coalesce(sum((metrics ->> 'promptTokens')::bigint), 0) as "totalPromptTokens",
                   coalesce(sum((metrics ->> 'completionTokens')::bigint), 0) as "totalCompletionTokens",
                   coalesce(sum((metrics ->> 'totalCost')::double precision), 0) as "totalCost",
                   max(metrics ->> 'currency') as "currency"
            from agent_trace_span
            where parent_span_id is null
              and start_ms >= #{fromMs} and start_ms <= #{toMs}
            """)
    Map<String, Object> summarizeRoots(@Param("fromMs") long fromMs, @Param("toMs") long toMs);
}
