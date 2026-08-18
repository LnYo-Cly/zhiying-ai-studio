package io.github.lnyocly.zhiying.api.identity.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ResetPasswordRequestDTO(
        @NotBlank String token,
        @NotBlank @Size(min = 10, max = 128, message = "密码至少 10 位") String newPassword
) {
}
