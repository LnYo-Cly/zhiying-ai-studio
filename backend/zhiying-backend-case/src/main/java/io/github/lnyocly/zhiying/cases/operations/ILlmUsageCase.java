package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.LlmUsageAggregateResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.LlmUsagePageResponseDTO;

import java.time.LocalDate;
import java.util.List;

/**
 * Read-only admin view over LLM usage telemetry.
 * Trigger 层只允许经由本用例读取用量端口，不得直连 domain 端口。
 */
public interface ILlmUsageCase {

    LlmUsagePageResponseDTO queryRecent(
            int page, int size,
            String userId, String providerId, String modelId, String status
    );

    List<LlmUsageAggregateResponseDTO> queryAggregates(
            LocalDate from, LocalDate to, String userId, String modelId
    );
}
