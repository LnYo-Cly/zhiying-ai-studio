package io.github.lnyocly.zhiying.api.billing.dto;

public record CheckoutRequestDTO(String planId, Integer amountCents, Integer credits) {
}
