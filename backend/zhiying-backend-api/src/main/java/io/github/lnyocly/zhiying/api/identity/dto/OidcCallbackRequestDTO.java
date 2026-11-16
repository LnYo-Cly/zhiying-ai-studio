package io.github.lnyocly.zhiying.api.identity.dto;

/**
 * 回调 query 参数。刻意做成对象而不是散落的 `@RequestParam`：请求日志切面按键名脱敏
 * （code/state 必须被掩掉，§6.7），散装 String 参数在 `args` 里没有键名可匹配。
 */
public record OidcCallbackRequestDTO(String code, String state, String error) {
}
