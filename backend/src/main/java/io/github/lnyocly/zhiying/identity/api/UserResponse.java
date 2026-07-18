package io.github.lnyocly.zhiying.identity.api;

import java.util.List;

public record UserResponse(
        String userId,
        String email,
        String displayName,
        List<String> roles
) {
}
