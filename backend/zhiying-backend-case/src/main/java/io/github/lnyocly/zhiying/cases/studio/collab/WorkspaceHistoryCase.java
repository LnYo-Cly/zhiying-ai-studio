package io.github.lnyocly.zhiying.cases.studio.collab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * 版本历史（P2）：op_log 时间点浏览 + 任意 seq 快照重建。
 * 快照 = document 基线 + log 重放到目标 seq（与 CollabRoom.load 同一重放语义）。
 * 只读浏览；「恢复」走协作 op 通道（后置——不删历史，op_log 是 append-only）。
 */
@Service
public class WorkspaceHistoryCase {

    private static final Logger log = LoggerFactory.getLogger(WorkspaceHistoryCase.class);
    private static final int MAX_HISTORY = 50;

    private final ProjectWorkspaceRepository workspaces;
    private final CollabOpLogRepository opLog;
    private final io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard accessGuard;
    private final ObjectMapper mapper;

    public WorkspaceHistoryCase(ProjectWorkspaceRepository workspaces, CollabOpLogRepository opLog,
                                io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard accessGuard, ObjectMapper mapper) {
        this.workspaces = workspaces;
        this.opLog = opLog;
        this.accessGuard = accessGuard;
        this.mapper = mapper;
    }

    public record HistoryEntry(long seq, String actorId, String opSummary, String createdAt) {
    }

    public record HistorySnapshot(long seq, long revision, JsonNode workflow, JsonNode worldbook, int nodeCount) {
    }

    /** 最近 N 条 op 的时间点列表（倒序）。 */
    public List<HistoryEntry> list(String projectId) {
        accessGuard.requireAccess(projectId, io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository.ROLE_VIEWER);
        // 新路径：listRecent 带写入时刻（seq 倒序）；未覆写 listRecent 的测试替身回退到 listSince。
        List<CollabOpLogRepository.TimedOpLogEntry> recent = opLog.listRecent(projectId, MAX_HISTORY);
        if (!recent.isEmpty()) {
            List<HistoryEntry> timed = new ArrayList<>(recent.size());
            for (CollabOpLogRepository.TimedOpLogEntry entry : recent) {
                timed.add(new HistoryEntry(entry.seq(), entry.actorId(), summarize(entry.opJson()),
                        entry.createdAt() == null ? "" : entry.createdAt().toString()));
            }
            return timed;
        }
        ProjectWorkspaceRepository.WorkspaceSnapshot snapshot = workspaces.findSnapshot(projectId);
        long latest = latestSeq(projectId, snapshot);
        List<CollabOpLogRepository.OpLogEntry> entries = opLog.listSince(projectId, Math.max(0, latest - MAX_HISTORY - 1), MAX_HISTORY + 1);
        List<HistoryEntry> result = new ArrayList<>();
        for (int i = entries.size() - 1; i >= 0; i--) {
            CollabOpLogRepository.OpLogEntry entry = entries.get(i);
            result.add(new HistoryEntry(entry.seq(), entry.actorId(), summarize(entry.opJson()), ""));
        }
        return result;
    }

    /** 重建目标 seq 时刻的文档快照（基线 + 重放）。 */
    public HistorySnapshot snapshotAt(String projectId, long seq) {
        accessGuard.requireAccess(projectId, io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository.ROLE_VIEWER);
        ProjectWorkspaceRepository.WorkspaceSnapshot snapshot = workspaces.findSnapshot(projectId);
        if (snapshot == null) {
            throw problem(HttpStatus.NOT_FOUND, "workspace_not_found", "项目尚未保存工作区", false);
        }
        long latest = latestSeq(projectId, snapshot);
        if (seq < 0 || seq > latest) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "seq 超出范围: " + seq + " (0-" + latest + ")", false);
        }
        ObjectNode document;
        try {
            document = (ObjectNode) mapper.readTree(snapshot.documentJson());
        } catch (Exception exception) {
            throw problem(HttpStatus.INTERNAL_SERVER_ERROR, "workspace_corrupt", "工作区数据损坏", false);
        }
        // 基线是 lastAppliedSeq 的状态：重放 (baseline, seq] 区间的 log
        long tailCount = opLog.countSince(projectId, snapshot.lastAppliedSeq());
        List<CollabOpLogRepository.OpLogEntry> tail = opLog.listSince(projectId, snapshot.lastAppliedSeq(), (int) Math.min(tailCount + 1, 100_000));
        int nodeCount = document.path("workflow").path("nodes").size();
        for (CollabOpLogRepository.OpLogEntry entry : tail) {
            if (entry.seq() > seq) break;
            if (entry.seq() <= snapshot.lastAppliedSeq()) continue;
            try {
                CollabOpApplier.apply(document, mapper.readTree(entry.opJson()), 0);
            } catch (Exception exception) {
                log.warn("history replay skip seq={} on {}: {}", entry.seq(), projectId, exception.toString());
            }
            nodeCount = document.path("workflow").path("nodes").size();
        }
        return new HistorySnapshot(seq, snapshot.revision(), document.path("workflow").deepCopy(),
                document.path("worldbook").deepCopy(), nodeCount);
    }

    /** seq 单调连续（每 op +1）：最新 seq = flush 基线 + 基线后的 log 条数。 */
    private long latestSeq(String projectId, ProjectWorkspaceRepository.WorkspaceSnapshot snapshot) {
        long baseline = snapshot == null ? 0 : snapshot.lastAppliedSeq();
        return baseline + opLog.countSince(projectId, baseline);
    }

    private String summarize(String opJson) {
        try {
            JsonNode op = mapper.readTree(opJson);
            String type = op.path("op").asText("");
            return switch (type) {
                case "node-create" -> "新建节点 " + op.path("node").path("title").asText("");
                case "node-delete" -> "删除节点";
                case "prop-patch" -> "修改 " + op.path("pointer").asText("");
                case "edge-upsert" -> "连线";
                case "edge-delete" -> "删线";
                case "worldbook-upsert" -> "世界书更新";
                case "worldbook-delete" -> "世界书删除";
                case "doc-patch" -> "改名";
                default -> type;
            };
        } catch (Exception exception) {
            return "";
        }
    }

    private ApiProblem problem(HttpStatus status, String code, String message, boolean retryable) {
        return new ApiProblem(status, code, message, retryable);
    }
}
