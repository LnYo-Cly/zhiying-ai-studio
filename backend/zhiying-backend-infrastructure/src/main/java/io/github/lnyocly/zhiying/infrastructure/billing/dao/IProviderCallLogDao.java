package io.github.lnyocly.zhiying.infrastructure.billing.dao;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Mapper;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * 供应商调用日志 DAO：每次模型调用记录选取的渠道、结果、耗时。
 */
@Mapper
public interface IProviderCallLogDao {

    @Insert("""
            insert into provider_call_log
                (model_id, modality, operation, provider_instance_id, channel_name,
                 credential_id, owner, status, error_code, error_message, duration_ms, request_id)
            values
                (#{modelId}, #{modality}, #{operation}, #{providerInstanceId}, #{channelName},
                 #{credentialId}, #{owner}, #{status}, #{errorCode}, #{errorMessage}, #{durationMs}, #{requestId})
            """)
    int insert(@Param("modelId") String modelId,
               @Param("modality") String modality,
               @Param("operation") String operation,
               @Param("providerInstanceId") String providerInstanceId,
               @Param("channelName") String channelName,
               @Param("credentialId") String credentialId,
               @Param("owner") String owner,
               @Param("status") String status,
               @Param("errorCode") String errorCode,
               @Param("errorMessage") String errorMessage,
               @Param("durationMs") Integer durationMs,
               @Param("requestId") String requestId);

    @Select("""
            select id, created_at as "createdAt", model_id as "modelId", modality, operation,
                   provider_instance_id as "providerInstanceId", channel_name as "channelName",
                   credential_id as "credentialId", owner, status, error_code as "errorCode",
                   error_message as "errorMessage", duration_ms as "durationMs", request_id as "requestId"
              from provider_call_log
             where model_id = coalesce(#{modelId,jdbcType=VARCHAR}, model_id)
               and provider_instance_id = coalesce(#{providerInstanceId,jdbcType=VARCHAR}, provider_instance_id)
               and status = coalesce(#{status,jdbcType=VARCHAR}, status)
             order by created_at desc
             limit #{limit} offset #{offset}
            """)
    List<Map<String, Object>> list(@Param("modelId") String modelId,
                                    @Param("providerInstanceId") String providerInstanceId,
                                    @Param("status") String status,
                                    @Param("limit") int limit,
                                    @Param("offset") int offset);

    @Select("""
            select count(*) from provider_call_log
             where model_id = coalesce(#{modelId,jdbcType=VARCHAR}, model_id)
               and provider_instance_id = coalesce(#{providerInstanceId,jdbcType=VARCHAR}, provider_instance_id)
               and status = coalesce(#{status,jdbcType=VARCHAR}, status)
            """)
    long count(@Param("modelId") String modelId,
               @Param("providerInstanceId") String providerInstanceId,
               @Param("status") String status);
}
