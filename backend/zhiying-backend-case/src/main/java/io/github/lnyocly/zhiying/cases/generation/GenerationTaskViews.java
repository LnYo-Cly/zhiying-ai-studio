package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationCandidateResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationErrorDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskKeys;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * generation-task.v1 响应快照与 agent 终态交付载荷的唯一映射处：REST 响应、SSE 事件
 * 与 agent 唤醒（异步投递/复用命中同步收尾）共用同一形状。
 */
public final class GenerationTaskViews {

    private GenerationTaskViews() {
    }

    static GenerationTaskResponseDTO toResponse(GenerationTask task) {
        return toResponse(task, task.status(), task.candidates(), task.error());
    }

    static GenerationTaskResponseDTO toResponse(GenerationTask task, GenerationTaskStatus status,
                                                List<GenerationCandidate> candidates, GenerationError error) {
        List<GenerationCandidateResponseDTO> candidateViews = candidates == null ? List.of()
                : candidates.stream().map(GenerationTaskViews::toResponse).toList();
        return new GenerationTaskResponseDTO(
                "generation-task.v1",
                task.taskId(),
                task.projectId(),
                task.shotId(),
                task.model(),
                status.value(),
                task.candidateCount(),
                task.providerTaskId(),
                candidateViews,
                error == null ? null : toResponse(error),
                task.createdAt(),
                task.updatedAt(),
                task.completedAt(),
                task.attemptCount(),
                GenerationTaskKeys.originOf(task.idempotencyKey()),
                GenerationTaskKeys.intentKeyOf(task.idempotencyKey()),
                task.ownerUserId()
        );
    }

    /**
     * Agent 终态交付载荷：异步唤醒（{@code deliverAsyncOperationResult}）与复用命中时的同步
     * 收尾（工具直接 completed）必须下发同一形状，调用方才能不区分来源地继续回合。
     */
    public static Map<String, Object> agentResult(GenerationTaskResponseDTO task) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", "succeeded".equals(task.status()));
        out.put("status", task.status());
        out.put("taskId", task.taskId());
        List<Map<String, Object>> items = new ArrayList<>();
        if (task.candidates() != null) {
            for (GenerationCandidateResponseDTO candidate : task.candidates()) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("candidateId", candidate.candidateId());
                item.put("videoUrl", candidate.videoUri());
                item.put("thumbnailUri", candidate.thumbnailUri());
                item.put("durationMs", candidate.durationMs());
                items.add(item);
            }
        }
        out.put("candidates", items);
        if (task.error() != null) {
            out.put("error", Map.of("code", task.error().code(), "message", task.error().message()));
        }
        return out;
    }

    private static GenerationCandidateResponseDTO toResponse(GenerationCandidate candidate) {
        return new GenerationCandidateResponseDTO(
                candidate.candidateId(),
                candidate.status().value(),
                candidate.videoUri(),
                candidate.thumbnailUri(),
                candidate.tailFrameUri(),
                candidate.durationMs(),
                candidate.model(),
                candidate.providerMetadata()
        );
    }

    private static GenerationErrorDTO toResponse(GenerationError error) {
        return new GenerationErrorDTO(error.code(), error.message(), error.retryable(),
                error.category() == null ? null : error.category().name(), error.providerContext());
    }
}
