package io.github.lnyocly.zhiying.api.identity.dto;

/** 无论邮箱是否注册都返回同一形状（防止账号枚举）。 */
public record ForgotPasswordSentResponseDTO(
        String email,
        long expiresInSeconds
) {
}
