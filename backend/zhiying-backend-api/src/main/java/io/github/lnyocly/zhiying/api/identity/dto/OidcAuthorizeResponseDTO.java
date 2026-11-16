package io.github.lnyocly.zhiying.api.identity.dto;

/**
 * POST /oidc/{code}/link 的返回：前端拿到 URL 后自己 `location.assign`。
 * access token 只活在内存、不在 cookie 里，普通导航带不上 Bearer，所以链接必须是 fetch + 跳转。
 */
public record OidcAuthorizeResponseDTO(String authorizeUrl) {
}
