package io.github.lnyocly.zhiying.api.billing.dto;

import java.time.Instant;

public record PaymentOrderResponseDTO(
        String id,
        String userId,
        int amountCents,
        int credits,
        String planId,
        String status,
        String gateway,
        String gatewayOrderId,
        String gatewayPayUrl,
        String gatewayCallbackData,
        Instant createdAt,
        Instant updatedAt,
        Instant completedAt
) {
}
