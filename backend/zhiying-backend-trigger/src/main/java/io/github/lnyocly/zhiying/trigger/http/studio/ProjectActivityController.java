package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.cases.studio.ProjectActivityCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** C2 项目活动流：生成 / 画布 / 评论三类动态的只读聚合（零新建表）。 */
@RestController
@RequestMapping("/api/v1/projects/{projectId}/activity")
public class ProjectActivityController {

    private final ProjectActivityCase activity;

    public ProjectActivityController(ProjectActivityCase activity) {
        this.activity = activity;
    }

    public record ActivityItemDTO(String id, String category, String kind, String actorId, String actorName,
                                  String summary, String detail, String nodeId, String occurredAt) {
    }

    public record ProjectActivityResponseDTO(String projectId, List<ActivityItemDTO> items) {
    }

    @GetMapping
    public ProjectActivityResponseDTO list(@PathVariable String projectId,
                                           @RequestParam(name = "limit", required = false, defaultValue = "40") int limit) {
        ProjectActivityCase.ProjectActivity result = activity.list(projectId, limit);
        return new ProjectActivityResponseDTO(result.projectId(), result.items().stream().map(this::toItem).toList());
    }

    private ActivityItemDTO toItem(ProjectActivityCase.ActivityItem item) {
        return new ActivityItemDTO(item.id(), item.category(), item.kind(), item.actorId(), item.actorName(),
                item.summary(), item.detail(), item.nodeId(), item.occurredAt());
    }
}
