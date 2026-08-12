package io.github.lnyocly.zhiying.api.billing.dto;

public record UserCreditsResponseDTO(String userId, int balance, String plan) {
}
