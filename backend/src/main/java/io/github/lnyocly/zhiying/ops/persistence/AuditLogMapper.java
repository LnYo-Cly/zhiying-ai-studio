package io.github.lnyocly.zhiying.ops.persistence;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;

@Mapper
public interface AuditLogMapper {

    @Insert("""
            insert into zy_audit_logs (
                id, actor_user_id, action, target, result, request_id, metadata, created_at
            )
            values (
                #{id}, #{actorUserId}, #{action}, #{target}, #{result}, #{requestId},
                cast(#{metadata} as jsonb), #{createdAt}
            )
            """)
    int insert(AuditLogEntity log);
}
