package io.github.lnyocly.zhiying.infrastructure.operations.dao;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.util.List;

/**
 * MyBatis mapper for the {@code llm_usage_daily} aggregate. Incremental upsert per event;
 * aggregate read for the admin usage view.
 */
@Mapper
public interface ILlmUsageDao {

    @Insert("""
            insert into llm_usage_daily
              (user_id, provider_id, model_id, day, request_count, input_tokens, output_tokens,
               cache_tokens, error_count, latency_ms_sum, latency_ms_max)
            values
              (#{userId}, #{providerId}, #{modelId}, current_date,
               #{requestCount}, #{inputTokens}, #{outputTokens},
               #{cacheTokens}, #{errorCount}, #{latencyMsSum}, #{latencyMsMax})
            on conflict (user_id, provider_id, model_id, day) do update set
              request_count  = llm_usage_daily.request_count  + excluded.request_count,
              input_tokens   = llm_usage_daily.input_tokens   + excluded.input_tokens,
              output_tokens  = llm_usage_daily.output_tokens  + excluded.output_tokens,
              cache_tokens   = llm_usage_daily.cache_tokens   + excluded.cache_tokens,
              error_count    = llm_usage_daily.error_count    + excluded.error_count,
              latency_ms_sum = llm_usage_daily.latency_ms_sum + excluded.latency_ms_sum,
              latency_ms_max = greatest(llm_usage_daily.latency_ms_max, excluded.latency_ms_max)
            """)
    void upsertIncrement(
            @Param("userId") String userId,
            @Param("providerId") String providerId,
            @Param("modelId") String modelId,
            @Param("requestCount") int requestCount,
            @Param("inputTokens") long inputTokens,
            @Param("outputTokens") long outputTokens,
            @Param("cacheTokens") long cacheTokens,
            @Param("errorCount") int errorCount,
            @Param("latencyMsSum") long latencyMsSum,
            @Param("latencyMsMax") long latencyMsMax
    );

    @Select("""
            <script>
            select day, user_id, provider_id, model_id, request_count, input_tokens, output_tokens,
                   cache_tokens, error_count, latency_ms_sum, latency_ms_max
            from llm_usage_daily
            where day between #{from} and #{to}
            <if test="userId != null and userId != ''"> and user_id = #{userId} </if>
            <if test="modelId != null and modelId != ''"> and model_id = #{modelId} </if>
            order by day desc, request_count desc
            limit 500
            </script>
            """)
    List<AggregateRow> selectAggregates(
            @Param("from") LocalDate from,
            @Param("to") LocalDate to,
            @Param("userId") String userId,
            @Param("modelId") String modelId
    );

    /** MyBatis row (map-underscore-to-camel-case is on). */
    record AggregateRow(
            LocalDate day, String userId, String providerId, String modelId,
            long requestCount, long inputTokens, long outputTokens, long cacheTokens,
            long errorCount, long latencyMsSum, long latencyMsMax
    ) {}
}
