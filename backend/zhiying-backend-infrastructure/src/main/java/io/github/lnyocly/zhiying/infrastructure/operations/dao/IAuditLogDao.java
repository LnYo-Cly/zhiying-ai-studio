package io.github.lnyocly.zhiying.infrastructure.operations.dao;

import io.github.lnyocly.zhiying.domain.operations.model.entity.AuditLogEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;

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
}
