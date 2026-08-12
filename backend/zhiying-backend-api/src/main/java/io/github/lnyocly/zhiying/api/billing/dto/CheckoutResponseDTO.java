package io.github.lnyocly.zhiying.api.billing.dto;

public record CheckoutResponseDTO(
        String orderId,
        String payUrl,
        int amountCents,
        int credits,
        String status
) {
}
