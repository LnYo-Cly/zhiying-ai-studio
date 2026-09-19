package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;

public interface IGenerationTaskCase {
    GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey);

    /**
     * Owner-explicit variant for off-request callers (composer worker, bridges) where no
     * login context exists; the HTTP path resolves the owner from the session instead.
     */
    GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey, String ownerUserId);

    GenerationTaskResponseDTO createFromAgentIntent(String projectId, String modelId, String prompt,
                                                    String aspectRatio, String intentKey);

    GenerationTaskResponseDTO get(String taskId);

    java.util.List<GenerationTaskResponseDTO> listRecent(int limit);

    void cancel(String taskId);
}
