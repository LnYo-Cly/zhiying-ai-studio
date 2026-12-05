package io.github.lnyocly.zhiying.domain.generation.adapter.repository;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;

import java.util.Optional;
import java.util.List;

public interface GenerationTaskRepository {

    GenerationTask save(GenerationTask task);

    /**
     * 幂等创建新建任务：按 {@code (project_id, idempotency_key)} 唯一约束原子占位。
     * 返回 true 表示当前行写入成功；返回 false 表示同幂等键已存在（不抛唯一约束异常，避免破坏外层事务）。
     */
    default boolean insertIfAbsent(GenerationTask task) {
        save(task);
        return true;
    }

    Optional<GenerationTask> findById(String taskId);

    Optional<GenerationTask> findByIdempotency(String projectId, String idempotencyKey);

    /** W4b 产物复用:同 project+user 内复用指纹命中的最近成功任务。 */
    Optional<GenerationTask> findReusable(String projectId, String ownerUserId, String reuseFingerprint);

    List<GenerationTask> findPending(int limit);

    /**
     * 死信集合：已 FAILED 且持久化 {@code error.code == generation_retry_exhausted} 的行，
     * 按持久化失败码判定（与当期重试配置无关）。最近失败优先。
     */
    List<GenerationTask> listRetryExhausted(int limit);

    List<GenerationTask> listRecent(int limit);

    /**
     * Admin 列表：projectId/status/origin 可选筛选（null/blank 表示不过滤，
     * status=active 表示 queued/submitted/running 组），created_at 倒序 + offset 分页。
     */
    List<GenerationTask> listAdmin(int offset, int limit, String projectId, String status, String origin);

    long countAdmin(String projectId, String status, String origin);

    /**
     * Episode 归组：同一 project 下幂等键包含 needle 的行（创建时间升序）。
     * needle 取 {@code agent_ep{N}:}（见 SerialTaskPolicy#episodeIntentNeedle）。
     */
    List<GenerationTask> listByIntentNeedle(String projectId, String needle, int limit);

    /**
     * Episode progress source (P2): latest row per (episode segment, shot) for one
     * project, so season aggregation no longer depends on a recent-rows window.
     * Rows are ordered by episode index then shot id; limit caps distinct shots.
     */
    List<GenerationTask> listEpisodeShots(String projectId, int limit);

    void cancel(String taskId);

    /**
     * 项目动态（C2）：项目下最近的终态/非终态任务，按完成/更新时间倒序。
     * 默认空集：既有测试替身不覆写时活动流退化为无生成动态。
     */
    default List<GenerationTask> listByProject(String projectId, int limit) {
        return List.of();
    }
}
