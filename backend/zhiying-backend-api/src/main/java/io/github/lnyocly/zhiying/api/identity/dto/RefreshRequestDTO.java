package io.github.lnyocly.zhiying.api.identity.dto;

/**
 * refreshToken 可空：cookie 架构下身份默认来自 zhiying_rt cookie，
 * body 仅在兼容期显式携带时生效（契约 auth-session-cookie-v1）。
 */
public record RefreshRequestDTO(String refreshToken) {
}
