package io.github.lnyocly.zhiying.api.identity.dto;

import java.util.List;

public record UserResponseDTO(
        String userId,
        String email,
        String displayName,
        List<String> roles
) {
}
