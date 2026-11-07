package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.cases.studio.CanvasCommentCase;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 画布评论（P2）：异步留言锚定节点/坐标；根评论支持一层回复、指派与重开。 */
@RestController
@RequestMapping("/api/v1/projects/{projectId}/comments")
public class CanvasCommentController {

    private final CanvasCommentCase comments;

    public CanvasCommentController(CanvasCommentCase comments) {
        this.comments = comments;
    }

    public record CommentListResponseDTO(List<Item> comments) {
        public record Item(String id, String authorName, String parentId, String nodeId,
                           double canvasX, double canvasY, String body, boolean resolved,
                           String createdAt, String assigneeUserId, String assigneeName,
                           String resolvedByUserId, String resolvedByName) {
        }
    }

    @GetMapping
    public CommentListResponseDTO list(@PathVariable String projectId) {
        return new CommentListResponseDTO(comments.list(projectId).stream().map(this::toItem).toList());
    }

    public record AddCommentRequestDTO(String nodeId, Double canvasX, Double canvasY, String body,
                                       String parentId, String assigneeUserId) {
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CommentListResponseDTO.Item add(@PathVariable String projectId, @RequestBody AddCommentRequestDTO request) {
        var item = comments.add(projectId,
                request.canvasX() == null ? 0 : request.canvasX(),
                request.canvasY() == null ? 0 : request.canvasY(),
                request.body(), request.parentId(), request.assigneeUserId(), request.nodeId());
        return toItem(item);
    }

    public record AssignCommentRequestDTO(String assigneeUserId) {
    }

    @PostMapping("/{commentId}/assign")
    public CommentListResponseDTO.Item assign(@PathVariable String projectId, @PathVariable String commentId,
                                              @RequestBody AssignCommentRequestDTO request) {
        return toItem(comments.assign(projectId, commentId, request.assigneeUserId()));
    }

    @PostMapping("/{commentId}/resolve")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resolve(@PathVariable String projectId, @PathVariable String commentId) {
        comments.resolve(projectId, commentId);
    }

    @PostMapping("/{commentId}/reopen")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reopen(@PathVariable String projectId, @PathVariable String commentId) {
        comments.reopen(projectId, commentId);
    }

    private CommentListResponseDTO.Item toItem(io.github.lnyocly.zhiying.domain.studio.adapter.repository.CanvasCommentRepository.Item item) {
        return new CommentListResponseDTO.Item(item.id(), item.authorName(), item.parentId(), item.nodeId(),
                item.canvasX(), item.canvasY(), item.body(), item.resolvedAt() != null,
                item.createdAt().toString(), item.assigneeUserId(), item.assigneeName(),
                item.resolvedByUserId(), item.resolvedByName());
    }
}
