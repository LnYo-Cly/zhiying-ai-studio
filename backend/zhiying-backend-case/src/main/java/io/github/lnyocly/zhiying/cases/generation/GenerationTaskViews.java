package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationCandidateResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationErrorDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;

import java.util.List;

/** generation-task.v1 响应快照的唯一映射处：REST 响应与 SSE 事件载荷共用。 */
final class GenerationTaskViews {

    private GenerationTaskViews() {
    }

    static GenerationTaskResponseDTO toResponse(GenerationTask task) {
        List<GenerationCandidateResponseDTO> candidates = task.candidates().stream()
                .map(GenerationTaskViews::toResponse)
                .toList();
        GenerationErrorDTO error = task.error() == null ? null : toResponse(task.error());
        return new GenerationTaskResponseDTO(
                "generation-task.v1",
                task.taskId(),
                task.projectId(),
                task.shotId(),
                task.model(),
                task.status().value(),
                task.candidateCount(),
                task.providerTaskId(),
                candidates,
                error,
                task.createdAt(),
                task.updatedAt(),
                task.completedAt()
        );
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
        return new GenerationErrorDTO(error.code(), error.message(), error.retryable());
    }
}
