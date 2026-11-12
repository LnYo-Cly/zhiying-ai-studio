package io.github.lnyocly.zhiying.domain.composer.adapter.repository;

import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface ComposerSubmissionRepository {
    Optional<ComposerSubmission> findById(String submissionId, String userId);

    /** Worker-facing read without a user scope: the video finalizer only knows the submission id. */
    default Optional<ComposerSubmission> findByIdForWorker(String submissionId) {
        return Optional.empty();
    }

    Optional<ComposerSubmission> findByClientRequestId(String userId, String clientRequestId);

    boolean insertIfAbsent(ComposerSubmission submission);

    int update(ComposerSubmission submission);

    default int updateTerminalIfActive(ComposerSubmission submission) {
        return update(submission);
    }

    default int updateClaimedTerminal(ComposerSubmission submission, int expectedAttemptCount) {
        return updateTerminalIfActive(submission);
    }

    default List<ComposerSubmission> findRunnable(Instant now, int limit) { return List.of(); }

    default Optional<ComposerSubmission> claim(String submissionId, String leaseOwner,
                                               Instant leaseUntil, Instant now) {
        return Optional.empty();
    }

    default int reclaimExpired(Instant now) { return 0; }

    /** 协作 P0：同镜活跃生成（跨用户），用于并发生成去重。 */
    default Optional<ComposerSubmission> findActiveByShot(String projectId, String nodeId) {
        return Optional.empty();
    }

    /** 协作 P0：项目内活跃生成计数，用于并发闸门。 */
    default int countActiveByProject(String projectId) {
        return 0;
    }

    /**
     * K4 节点级媒体版本历史：同项目同节点（composer_submission.project_id + shot_node_id）的成功提交，
     * 按创建时间倒序取最近 {@code limit} 条。项目访问权限由 case 层先行判定。
     */
    default List<ComposerSubmission> listSucceededByShot(String projectId, String nodeId, int limit) {
        return List.of();
    }

    /** Reserved for a provider with a verifiable idempotency boundary; current worker is fail-closed. */
    default int requeue(String submissionId, Instant nextAttemptAt, Instant now) { return 0; }

    // ---- admin audit surface (P3 gap 6): cross-user reads, no user scope ----

    /** Cross-user submission page for admin audit, newest first; blank filters mean "all". */
    default List<ComposerSubmission> listForAdmin(String status, String modality, String userId,
                                                  int limit, int offset) { return List.of(); }

    /** Total rows matching the admin filters. */
    default long countForAdmin(String status, String modality, String userId) { return 0; }

    /** Cross-user detail read for admin audit. */
    default Optional<ComposerSubmission> findByIdForAdmin(String submissionId) { return Optional.empty(); }
}
