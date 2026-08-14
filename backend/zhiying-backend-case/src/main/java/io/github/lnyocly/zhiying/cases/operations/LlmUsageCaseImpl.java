package io.github.lnyocly.zhiying.cases.operations;

import io.github.lnyocly.zhiying.api.operations.dto.LlmUsageAggregateResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.LlmUsageEventResponseDTO;
import io.github.lnyocly.zhiying.api.operations.dto.LlmUsagePageResponseDTO;
import io.github.lnyocly.zhiying.domain.operations.adapter.port.LlmUsagePort;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;

@Service
@RequiredArgsConstructor
public class LlmUsageCaseImpl implements ILlmUsageCase {

    private final LlmUsagePort port;

    @Override
    public LlmUsagePageResponseDTO queryRecent(
            int page, int size,
            String userId, String providerId, String modelId, String status
    ) {
        LlmUsagePort.LlmUsagePage result = port.queryRecent(
                new LlmUsagePort.LlmUsageQuery(page, size, userId, providerId, modelId, status));
        return new LlmUsagePageResponseDTO(
                result.items().stream().map(LlmUsageCaseImpl::toEventDto).toList(),
                result.total(),
                result.page(),
                result.size()
        );
    }

    @Override
    public List<LlmUsageAggregateResponseDTO> queryAggregates(
            LocalDate from, LocalDate to, String userId, String modelId
    ) {
        return port.queryAggregates(new LlmUsagePort.LlmUsageAggregateQuery(from, to, userId, modelId))
                .stream()
                .map(agg -> new LlmUsageAggregateResponseDTO(
                        agg.day(), agg.userId(), agg.providerId(), agg.modelId(),
                        agg.requestCount(), agg.inputTokens(), agg.outputTokens(), agg.cacheTokens(),
                        agg.errorCount(), agg.latencyMsSum(), agg.latencyMsMax()))
                .toList();
    }

    private static LlmUsageEventResponseDTO toEventDto(LlmUsagePort.LlmUsageEvent event) {
        return new LlmUsageEventResponseDTO(
                event.id(), event.timestamp(), event.requestId(), event.userId(),
                event.providerId(), event.modelId(), event.inputTokens(), event.outputTokens(),
                event.cacheTokens(), event.ttftMs(), event.totalMs(), event.status(), event.errorMessage()
        );
    }
}
