package io.github.lnyocly.zhiying.generation.domain;

import io.github.lnyocly.zhiying.generation.api.GenerationCandidateResponse;
import io.github.lnyocly.zhiying.generation.api.GenerationTaskResponse;

import java.time.Instant;
import java.util.List;

public record GenerationTask(
        String taskId,
        String projectId,
        String shotId,
        String model,
        int candidateCount,
        String idempotencyKey,
        String requestFingerprint,
        /** Serialized GenerationRequest. The poller submits asynchronously and needs the prompt. */
        String requestPayloadJson,
        GenerationTaskStatus status,
        String providerTaskId,
        List<GenerationCandidate> candidates,
        GenerationError error,
        Instant createdAt,
        Instant updatedAt,
        Instant completedAt
) {

    public GenerationTaskResponse toResponse() {
        List<GenerationCandidateResponse> responseCandidates = candidates.stream()
                .map(candidate -> new GenerationCandidateResponse(
                        candidate.candidateId(),
                        candidate.status(),
                        candidate.videoUri(),
                        candidate.thumbnailUri(),
                        candidate.tailFrameUri(),
                        candidate.durationMs(),
                        candidate.model(),
                        candidate.providerMetadata()
                ))
                .toList();
        return new GenerationTaskResponse(
                "generation-task.v1",
                taskId,
                projectId,
                shotId,
                model,
                status,
                candidateCount,
                providerTaskId,
                responseCandidates,
                error,
                createdAt,
                updatedAt,
                completedAt
        );
    }
}
