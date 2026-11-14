package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationBatchRequest;

import java.util.List;

/** Read-only host preflight; implemented by the case layer, consumed by tool execution. */
public interface GenerationIntentPreflightPort {
    List<String> validate(String userId, String projectId, GenerationBatchRequest.Parsed batch);
}
