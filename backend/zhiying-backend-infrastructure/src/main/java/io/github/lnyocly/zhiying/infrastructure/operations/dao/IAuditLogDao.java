package io.github.lnyocly.zhiying.infrastructure.operations.dao;

import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IAuditLogDao {

    @Insert("""
            insert into operations_audit_log (
                id, actor_user_id, action, target, result, request_id, metadata, created_at
            )
            values (
                #{id}, #{actorUserId}, #{action}, #{target}, #{result}, #{requestId},
                cast(#{metadata} as jsonb), #{createdAt}
            )
            """)
    int insert(AuditLogEntity log);

    @Select("""
            <script>
            select id,
                   actor_user_id as "actorUserId",
                   action,
                   target,
                   result,
                   request_id as "requestId",
                   metadata::text as metadata,
                   created_at as "createdAt"
            from operations_audit_log
            where created_at &gt;= #{from}
              and created_at &lt;= #{to}
              <if test="actionPrefix != null and actionPrefix != ''">
                and action like #{actionPrefix} || '%'
              </if>
              <if test="q != null and q != ''">
                and (
                  action ilike '%' || #{q} || '%'
                  or target ilike '%' || #{q} || '%'
                  or coalesce(request_id, '') ilike '%' || #{q} || '%'
                  or coalesce(actor_user_id, '') ilike '%' || #{q} || '%'
                )
              </if>
            order by created_at desc
            limit #{limit} offset #{offset}
            </script>
            """)
    List<AuditLogEntity> list(
            @Param("q") String q,
            @Param("actionPrefix") String actionPrefix,
            @Param("from") Instant from,
            @Param("to") Instant to,
            @Param("limit") int limit,
            @Param("offset") int offset
    );

    @Select("""
            <script>
            select count(1)
            from operations_audit_log
            where created_at &gt;= #{from}
              and created_at &lt;= #{to}
              <if test="actionPrefix != null and actionPrefix != ''">
                and action like #{actionPrefix} || '%'
              </if>
              <if test="q != null and q != ''">
                and (
                  action ilike '%' || #{q} || '%'
                  or target ilike '%' || #{q} || '%'
                  or coalesce(request_id, '') ilike '%' || #{q} || '%'
                  or coalesce(actor_user_id, '') ilike '%' || #{q} || '%'
                )
              </if>
            </script>
            """)
    long count(
            @Param("q") String q,
            @Param("actionPrefix") String actionPrefix,
            @Param("from") Instant from,
            @Param("to") Instant to
    );
}
