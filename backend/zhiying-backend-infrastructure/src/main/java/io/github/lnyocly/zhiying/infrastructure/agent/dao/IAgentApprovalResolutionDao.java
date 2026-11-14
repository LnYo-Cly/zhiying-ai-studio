package io.github.lnyocly.zhiying.infrastructure.agent.dao;

import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentApprovalResolutionEntity;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface IAgentApprovalResolutionDao {

    String COLUMNS = """
            id, wait_id as waitId, session_id as sessionId, user_id as userId,
            run_id as runId, resume_run_id as resumeRunId, tool_name as toolName,
            call_id as callId, arguments_json::text as argumentsJson,
            effective_arguments_json::text as effectiveArgumentsJson,
            overrides_json::text as overridesJson, batch_id as batchId, verdict, note,
            task_id as taskId, ops_applied as opsApplied, ops_skipped as opsSkipped,
            skipped_kinds::text as skippedKindsJson, decided_by as decidedBy,
            wait_created_at as waitCreatedAt, resolved_at as resolvedAt
            """;

    /**
     * Terminal row per wait — {@code on conflict do nothing} keeps a duplicate
     * delivery/cancel replay idempotent instead of writing a second history row.
     */
    @Insert("""
            insert into agent_approval_resolution(
              wait_id, session_id, user_id, run_id, resume_run_id, tool_name, call_id,
              arguments_json, effective_arguments_json, overrides_json, batch_id,
              verdict, note, task_id, ops_applied, ops_skipped,
              skipped_kinds, decided_by, wait_created_at, resolved_at
            ) values (
              #{waitId}, #{sessionId}, #{userId}, #{runId}, #{resumeRunId},
              #{toolName}, #{callId}, cast(#{argumentsJson} as jsonb),
              cast(#{effectiveArgumentsJson} as jsonb), cast(#{overridesJson} as jsonb), #{batchId},
              #{verdict}, #{note}, #{taskId}, #{opsApplied}, #{opsSkipped},
              cast(#{skippedKindsJson} as jsonb), #{decidedBy}, #{waitCreatedAt}, #{resolvedAt}
            )
            on conflict (wait_id) do nothing
            """)
    int insertIfAbsent(AgentApprovalResolutionEntity entity);

    @Select("""
            <script>
            select\s""" + COLUMNS + """
            from agent_approval_resolution
            <where>
              <if test="userId != null and userId != ''">and user_id = #{userId}</if>
              <if test="sessionId != null and sessionId != ''">and session_id = #{sessionId}</if>
              <if test="runId != null and runId != ''">and (run_id = #{runId} or resume_run_id = #{runId})</if>
              <if test="verdict != null and verdict != ''">and verdict = #{verdict}</if>
            </where>
            order by resolved_at desc, id desc
            limit #{limit} offset #{offset}
            </script>
            """)
    List<AgentApprovalResolutionEntity> list(@Param("userId") String userId,
                                             @Param("sessionId") String sessionId,
                                             @Param("runId") String runId,
                                             @Param("verdict") String verdict,
                                             @Param("offset") int offset,
                                             @Param("limit") int limit);

    @Select("""
            <script>
            select count(*) from agent_approval_resolution
            <where>
              <if test="userId != null and userId != ''">and user_id = #{userId}</if>
              <if test="sessionId != null and sessionId != ''">and session_id = #{sessionId}</if>
              <if test="runId != null and runId != ''">and (run_id = #{runId} or resume_run_id = #{runId})</if>
              <if test="verdict != null and verdict != ''">and verdict = #{verdict}</if>
            </where>
            </script>
            """)
    long count(@Param("userId") String userId,
               @Param("sessionId") String sessionId,
               @Param("runId") String runId,
               @Param("verdict") String verdict);
}
