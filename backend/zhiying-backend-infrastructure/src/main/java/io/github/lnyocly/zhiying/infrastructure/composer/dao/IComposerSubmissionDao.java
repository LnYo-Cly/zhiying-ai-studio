package io.github.lnyocly.zhiying.infrastructure.composer.dao;

import io.github.lnyocly.zhiying.infrastructure.composer.dao.po.ComposerSubmissionPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface IComposerSubmissionDao {
    @Select("""
            select submission_id as "submissionId", user_id as "userId", client_request_id as "clientRequestId",
                   quote_id as "quoteId", draft_fingerprint as "draftFingerprint", draft_json as "draftJson",
                   status, modality, task_id as "taskId", reserved_credits as "reservedCredits", progress, attempt_count as "attemptCount",
                   result_json as "resultJson", error_code as "errorCode", error_message as "errorMessage",
                   created_at as "createdAt", updated_at as "updatedAt"
            from composer_submission where submission_id = #{submissionId} and user_id = #{userId}
            """)
    ComposerSubmissionPO findById(@Param("submissionId") String submissionId, @Param("userId") String userId);

    @Select("""
            select submission_id as "submissionId", user_id as "userId", client_request_id as "clientRequestId",
                   quote_id as "quoteId", draft_fingerprint as "draftFingerprint", draft_json as "draftJson",
                   status, modality, task_id as "taskId", reserved_credits as "reservedCredits", progress, attempt_count as "attemptCount",
                   result_json as "resultJson", error_code as "errorCode", error_message as "errorMessage",
                   created_at as "createdAt", updated_at as "updatedAt"
            from composer_submission where submission_id = #{submissionId}
            """)
    ComposerSubmissionPO findByIdForWorker(@Param("submissionId") String submissionId);

    @Select("""
            select submission_id as "submissionId", user_id as "userId", client_request_id as "clientRequestId",
                   quote_id as "quoteId", draft_fingerprint as "draftFingerprint", draft_json as "draftJson",
                   status, modality, task_id as "taskId", reserved_credits as "reservedCredits", progress, attempt_count as "attemptCount",
                   result_json as "resultJson", error_code as "errorCode", error_message as "errorMessage",
                   created_at as "createdAt", updated_at as "updatedAt"
            from composer_submission where user_id = #{userId} and client_request_id = #{clientRequestId}
            """)
    ComposerSubmissionPO findByClientRequestId(@Param("userId") String userId,
                                               @Param("clientRequestId") String clientRequestId);

    @Select("""
            select submission_id as "submissionId", user_id as "userId", client_request_id as "clientRequestId",
                   quote_id as "quoteId", draft_fingerprint as "draftFingerprint", draft_json as "draftJson",
                   status, modality, task_id as "taskId", reserved_credits as "reservedCredits", progress, attempt_count as "attemptCount",
                   result_json as "resultJson", error_code as "errorCode", error_message as "errorMessage",
                   created_at as "createdAt", updated_at as "updatedAt"
            from composer_submission
            where (status = 'queued' and next_attempt_at <= #{now})
               or (status = 'running' and lease_until < #{now} and task_id is null)
            order by created_at, submission_id
            limit #{limit}
            """)
    List<ComposerSubmissionPO> findRunnable(@Param("now") Instant now, @Param("limit") int limit);

    @Update("""
            update composer_submission
               set status = 'running', attempt_count = attempt_count + 1,
                   lease_owner = #{leaseOwner}, lease_until = #{leaseUntil}, updated_at = #{now}
             where submission_id = #{submissionId}
               and ((status = 'queued' and next_attempt_at <= #{now})
                 or (status = 'running' and lease_until < #{now} and task_id is null))
            """)
    int claim(@Param("submissionId") String submissionId, @Param("leaseOwner") String leaseOwner,
              @Param("leaseUntil") Instant leaseUntil, @Param("now") Instant now);

    @Update("""
            update composer_submission
               set status = 'queued', lease_owner = null, lease_until = null,
                   next_attempt_at = #{now}, updated_at = #{now}
             where status = 'running' and lease_until < #{now} and task_id is null
            """)
    int reclaimExpired(@Param("now") Instant now);

    @Update("""
            update composer_submission
               set status = 'queued', lease_owner = null, lease_until = null,
                   next_attempt_at = #{nextAttemptAt}, updated_at = #{now}
             where submission_id = #{submissionId} and status = 'running'
            """)
    int requeue(@Param("submissionId") String submissionId,
                @Param("nextAttemptAt") Instant nextAttemptAt,
                @Param("now") Instant now);

    @Insert("""
            insert into composer_submission
              (submission_id, user_id, client_request_id, quote_id, draft_fingerprint, draft_json,
               status, modality, task_id, reserved_credits, progress, result_json, error_code, error_message, created_at, updated_at,
               project_id, shot_node_id)
            values (#{submissionId}, #{userId}, #{clientRequestId}, #{quoteId}, #{draftFingerprint},
                    cast(#{draftJson} as jsonb), #{status}, #{modality}, #{taskId}, #{reservedCredits},
                    #{progress}, cast(#{resultJson} as jsonb), #{errorCode}, #{errorMessage}, #{createdAt}, #{updatedAt},
                    cast(#{draftJson} as jsonb) ->> 'projectId',
                    cast(#{draftJson} as jsonb) ->> 'nodeId')
            on conflict (user_id, client_request_id) do nothing
            """)
    int insertIfAbsent(ComposerSubmissionPO submission);

    @Select("""
            select submission_id as "submissionId", user_id as "userId", client_request_id as "clientRequestId",
                   quote_id as "quoteId", draft_fingerprint as "draftFingerprint", draft_json as "draftJson",
                   status, modality, task_id as "taskId", reserved_credits as "reservedCredits", progress, attempt_count as "attemptCount",
                   result_json as "resultJson", error_code as "errorCode", error_message as "errorMessage",
                   created_at as "createdAt", updated_at as "updatedAt"
            from composer_submission
            where project_id = #{projectId} and shot_node_id = #{nodeId}
              and status in ('queued', 'running')
            order by created_at
            limit 1
            """)
    ComposerSubmissionPO findActiveByShot(@Param("projectId") String projectId, @Param("nodeId") String nodeId);

    @Select("""
            select count(*) from composer_submission
            where project_id = #{projectId} and status in ('queued', 'running')
            """)
    int countActiveByProject(@Param("projectId") String projectId);

    @Select("""
            select submission_id as "submissionId", user_id as "userId", client_request_id as "clientRequestId",
                   quote_id as "quoteId", draft_fingerprint as "draftFingerprint", draft_json as "draftJson",
                   status, modality, task_id as "taskId", reserved_credits as "reservedCredits", progress, attempt_count as "attemptCount",
                   result_json as "resultJson", error_code as "errorCode", error_message as "errorMessage",
                   created_at as "createdAt", updated_at as "updatedAt"
            from composer_submission
            where project_id = #{projectId} and shot_node_id = #{nodeId} and status = 'succeeded'
            order by created_at desc, submission_id desc
            limit #{limit}
            """)
    List<ComposerSubmissionPO> listSucceededByShot(@Param("projectId") String projectId,
                                                  @Param("nodeId") String nodeId,
                                                  @Param("limit") int limit);

    @Update("""
            update composer_submission
               set status = #{status}, task_id = #{taskId}, reserved_credits = #{reservedCredits}, progress = #{progress},
                   result_json = cast(#{resultJson} as jsonb), error_code = #{errorCode},
                   error_message = #{errorMessage}, updated_at = #{updatedAt}
             where submission_id = #{submissionId} and user_id = #{userId}
            """)
    int update(ComposerSubmissionPO submission);

    @Update("""
            update composer_submission
               set status = #{status}, task_id = #{taskId}, reserved_credits = #{reservedCredits},
                   progress = #{progress}, attempt_count = #{attemptCount}, result_json = cast(#{resultJson} as jsonb),
                   error_code = #{errorCode}, error_message = #{errorMessage}, lease_owner = null,
                   lease_until = null, next_attempt_at = #{updatedAt}, updated_at = #{updatedAt}
             where submission_id = #{submissionId} and user_id = #{userId}
               and status in ('queued', 'running')
            """)
    int updateTerminalIfActive(ComposerSubmissionPO submission);

    @Update("""
            update composer_submission
               set status = #{submission.status}, task_id = #{submission.taskId}, reserved_credits = #{submission.reservedCredits},
                   progress = #{submission.progress}, attempt_count = #{submission.attemptCount}, result_json = cast(#{submission.resultJson} as jsonb),
                   error_code = #{submission.errorCode}, error_message = #{submission.errorMessage}, lease_owner = null,
                   lease_until = null, next_attempt_at = #{submission.updatedAt}, updated_at = #{submission.updatedAt}
             where submission_id = #{submission.submissionId} and user_id = #{submission.userId}
               and status = 'running' and attempt_count = #{expectedAttemptCount}
            """)
    int updateClaimedTerminal(@Param("submission") ComposerSubmissionPO submission, @Param("expectedAttemptCount") int expectedAttemptCount);

    // ---- admin audit reads (P3 gap 6): cross-user, no user scope ----

    String ADMIN_COLUMNS = """
            submission_id as "submissionId", user_id as "userId", client_request_id as "clientRequestId",
            quote_id as "quoteId", draft_fingerprint as "draftFingerprint", draft_json as "draftJson",
            status, modality, task_id as "taskId", reserved_credits as "reservedCredits", progress,
            attempt_count as "attemptCount", result_json as "resultJson", error_code as "errorCode",
            error_message as "errorMessage", created_at as "createdAt", updated_at as "updatedAt"
            """;

    @Select("""
            <script>
            select\s""" + ADMIN_COLUMNS + """
            from composer_submission
            <where>
              <if test="status != null and status != ''">and status = #{status}</if>
              <if test="modality != null and modality != ''">and modality = #{modality}</if>
              <if test="userId != null and userId != ''">and user_id = #{userId}</if>
            </where>
            order by created_at desc, submission_id desc
            limit #{limit} offset #{offset}
            </script>
            """)
    List<ComposerSubmissionPO> listForAdmin(@Param("status") String status,
                                            @Param("modality") String modality,
                                            @Param("userId") String userId,
                                            @Param("limit") int limit,
                                            @Param("offset") int offset);

    @Select("""
            <script>
            select count(*) from composer_submission
            <where>
              <if test="status != null and status != ''">and status = #{status}</if>
              <if test="modality != null and modality != ''">and modality = #{modality}</if>
              <if test="userId != null and userId != ''">and user_id = #{userId}</if>
            </where>
            </script>
            """)
    long countForAdmin(@Param("status") String status,
                       @Param("modality") String modality,
                       @Param("userId") String userId);

    @Select("""
            select\s""" + ADMIN_COLUMNS + """
            from composer_submission where submission_id = #{submissionId}
            """)
    ComposerSubmissionPO findByIdForAdmin(@Param("submissionId") String submissionId);
}
