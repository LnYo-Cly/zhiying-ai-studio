package io.github.lnyocly.zhiying.api.identity.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record LoginRequestDTO(
        @NotBlank @Email @Size(max = 320) String email,
        @NotBlank @Size(max = 128) String password
) {
}
