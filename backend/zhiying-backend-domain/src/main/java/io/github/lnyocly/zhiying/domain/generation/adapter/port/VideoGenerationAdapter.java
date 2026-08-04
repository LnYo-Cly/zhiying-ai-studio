package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;

import java.util.List;
import java.util.Map;

/**
 * Model-neutral boundary. Implementations translate the canonical package to
 * the user's ai4j VideoService; provider HTTP never belongs in this package.
 */
public interface VideoGenerationAdapter {

    String model();

    boolean supports(String model);

    AdapterCapabilities capabilities();

    SubmittedTask submit(GenerationTask task);

    ProviderTaskStatus poll(GenerationTask task);

    NormalizedCandidate normalizeCandidate(ProviderCandidate candidate);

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
            String rawPayload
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
