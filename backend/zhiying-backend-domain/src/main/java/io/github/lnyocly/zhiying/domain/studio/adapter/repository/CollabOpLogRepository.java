package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

import java.util.List;

/** 画布协作 op 日志（P1）：append-only，每行一个 op 一个 seq。 */
public interface CollabOpLogRepository {

    /**
     * 追加一批 op（seq 从 fromSeq 起连续分配）；撞唯一约束抛 DuplicateKeyException，
     * 由调用方决定重试或重载房间。
     *
     * @return 实际写入行数
     */
    int appendBatch(String workspaceId, long fromSeq, String actorId, List<String> opJsons);

    /** seq 严格大于 afterSeq 的日志（升序，最多 limit 行）——断线补发与房间重建用。 */
    List<OpLogEntry> listSince(String workspaceId, long afterSeq, int limit);

    /** 快照点之后的日志行数（判断补发是否超阈值回 snapshot）。 */
    long countSince(String workspaceId, long afterSeq);

    record OpLogEntry(long seq, String actorId, String opJson) {
    }
}
