package io.github.lnyocly.zhiying.api.identity.dto;

import jakarta.validation.constraints.NotBlank;

public record VerifyEmailRequestDTO(@NotBlank String token) {
}
