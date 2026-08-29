package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.cases.studio.collab.WorkspaceHistoryCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 版本历史（P2）：op_log 时间点浏览 + 任意 seq 快照重建（只读）。 */
@RestController
@RequestMapping("/api/v1/projects/{projectId}/workspace/history")
public class WorkspaceHistoryController {

    private final WorkspaceHistoryCase history;

    public WorkspaceHistoryController(WorkspaceHistoryCase history) {
        this.history = history;
    }

    public record HistoryListResponseDTO(List<Item> entries) {
        public record Item(long seq, String actorId, String summary) {
        }
    }

    @GetMapping
    public HistoryListResponseDTO list(@PathVariable String projectId) {
        List<HistoryListResponseDTO.Item> items = history.list(projectId).stream()
                .map(entry -> new HistoryListResponseDTO.Item(entry.seq(), entry.actorId(), entry.opSummary()))
                .toList();
        return new HistoryListResponseDTO(items);
    }

    public record HistorySnapshotResponseDTO(long seq, long revision, int nodeCount,
                                             Object workflow, Object worldbook) {
    }

    @GetMapping("/{seq}")
    public HistorySnapshotResponseDTO snapshotAt(@PathVariable String projectId, @PathVariable long seq) {
        WorkspaceHistoryCase.HistorySnapshot snapshot = history.snapshotAt(projectId, seq);
        return new HistorySnapshotResponseDTO(snapshot.seq(), snapshot.revision(), snapshot.nodeCount(),
                snapshot.workflow(), snapshot.worldbook());
    }
}
