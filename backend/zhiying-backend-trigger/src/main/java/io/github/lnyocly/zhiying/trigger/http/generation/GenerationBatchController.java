package io.github.lnyocly.zhiying.trigger.http.generation;

import io.github.lnyocly.zhiying.cases.generation.batch.GenerationBatchControl;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Y7-PR2 batch board API (§5.2). Every entry is owner-scoped inside the case: a
 * non-owner (or unknown batch) gets 404, so the endpoint never leaks existence.
 * Item progress is read here (polled by the board); SSE only carries the batch
 * lifecycle hints on the agent run channel.
 */
@RestController
@RequestMapping("/api/v1/generation-batches")
public class GenerationBatchController {

    private final GenerationBatchControl batches;

    public GenerationBatchController(GenerationBatchControl batches) {
        this.batches = batches;
    }

    /** 页面刷新/切回会话：按会话取本人最近一批，前端据此恢复制作看板。 */
    @GetMapping("/latest")
    public Map<String, Object> latest(@RequestParam String sessionId) {
        return batches.latestForSession(sessionId);
    }

    @GetMapping("/{batchId}")
    public Map<String, Object> get(@PathVariable String batchId) {
        return batches.detail(batchId);
    }

    @PostMapping("/{batchId}/cancel")
    public Map<String, Object> cancel(@PathVariable String batchId) {
        return batches.cancel(batchId);
    }

    @PostMapping("/{batchId}/items/{index}/retry")
    public Map<String, Object> retry(@PathVariable String batchId, @PathVariable int index) {
        return batches.retry(batchId, index);
    }
}
