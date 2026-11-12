package io.github.lnyocly.zhiying.trigger.http.composer;

import io.github.lnyocly.zhiying.api.composer.dto.ComposerNodeHistoryResponseDTO;
import io.github.lnyocly.zhiying.cases.composer.IComposerNodeHistoryCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** K4 节点级媒体版本历史（只读）：项目成员可读同项目节点历次成功生成。 */
@RestController
@RequestMapping("/api/v1/projects/{projectId}/nodes/{nodeId}/media-history")
public class ComposerNodeHistoryController {

    private final IComposerNodeHistoryCase history;

    public ComposerNodeHistoryController(IComposerNodeHistoryCase history) {
        this.history = history;
    }

    @GetMapping
    public ComposerNodeHistoryResponseDTO list(@PathVariable String projectId, @PathVariable String nodeId) {
        return history.list(projectId, nodeId);
    }
}
