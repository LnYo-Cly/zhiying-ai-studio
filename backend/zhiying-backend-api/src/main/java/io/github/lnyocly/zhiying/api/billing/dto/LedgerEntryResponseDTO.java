package io.github.lnyocly.zhiying.api.billing.dto;

import java.time.Instant;

public record LedgerEntryResponseDTO(
        String id,
        String userId,
        String type,
        int amount,
        int balanceAfter,
        String refType,
        String refId,
        String note,
        Instant createdAt
) {
}
