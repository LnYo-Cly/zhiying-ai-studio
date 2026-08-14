package io.github.lnyocly.zhiying.trigger.http.operations;

import io.github.lnyocly.zhiying.api.operations.dto.LlmUsageAggregateResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.LlmUsagePageResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.ILlmUsageCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * Read-only admin view over LLM usage. Auth enforced on /api/v1/admin/** by SaTokenSecurityConfig.
 */
@RestController
@RequestMapping("/api/v1/admin/llm-usage")
@RequiredArgsConstructor
public class LlmUsageController {

    private final ILlmUsageCase llmUsageCase;

    @GetMapping("/recent")
    public LlmUsagePageResponseDTO recent(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "50") int size,
            @RequestParam(required = false) String userId,
            @RequestParam(required = false) String providerId,
            @RequestParam(required = false) String modelId,
            @RequestParam(required = false) String status) {
        return llmUsageCase.queryRecent(page, size, userId, providerId, modelId, status);
    }

    @GetMapping("/aggregates")
    public List<LlmUsageAggregateResponseDTO> aggregates(
            @RequestParam(required = false) LocalDate from,
            @RequestParam(required = false) LocalDate to,
            @RequestParam(required = false) String userId,
            @RequestParam(required = false) String modelId) {
        return llmUsageCase.queryAggregates(from, to, userId, modelId);
    }
}
