package io.github.lnyocly.zhiying.generation.port;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.lnyocly.zhiying.generation.api.GenerationRequest;
import io.github.lnyocly.zhiying.generation.domain.GenerationError;
import io.github.lnyocly.zhiying.generation.domain.GenerationTaskStatus;

import java.util.List;
import java.util.Map;

/**
 * Model-neutral boundary. Implementations translate the canonical package to
 * the user's ai4j VideoService; provider HTTP never belongs in this package.
 */
public interface VideoGenerationAdapter {

    String model();

    AdapterCapabilities capabilities();

    SubmittedTask submit(GenerationRequest request, AdapterContext context);

    ProviderTaskStatus poll(String providerTaskId, AdapterContext context);

    NormalizedCandidate normalizeCandidate(ProviderCandidate candidate, AdapterContext context);

    record AdapterCapabilities(
            boolean textPrompt,
            boolean imageReferences,
            boolean firstFrame,
            boolean lastFrame,
            boolean referenceVideo,
            int maxDurationSeconds,
            int maxCandidates
    ) {
    }

    record AdapterContext(String taskId, String projectId) {
    }

    record SubmittedTask(String providerTaskId) {
    }

    record ProviderTaskStatus(
            GenerationTaskStatus status,
            String providerTaskId,
            List<ProviderCandidate> candidates,
            GenerationError error
    ) {
    }

    record ProviderCandidate(
            String candidateId,
            String videoUri,
            String thumbnailUri,
            String tailFrameUri,
            Long durationMs,
            Map<String, Object> providerMetadata,
            JsonNode rawPayload
    ) {
    }

    record NormalizedCandidate(
            String candidateId,
            String videoUri,
            String thumbnailUri,
            String tailFrameUri,
            Long durationMs,
            Map<String, Object> providerMetadata
    ) {
    }
}
