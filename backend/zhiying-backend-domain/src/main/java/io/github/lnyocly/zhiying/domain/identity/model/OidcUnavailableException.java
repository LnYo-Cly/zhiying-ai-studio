package io.github.lnyocly.zhiying.domain.identity.model;

/**
 * OIDC 链路当前不可用：事务存储（Redis）不可用、出站请求失败、discovery 与库里的 issuer 不一致。
 * 统一映射 503 `oidc_unavailable`——不降级、不跳过校验（§3.2）。
 */
public class OidcUnavailableException extends RuntimeException {

    public OidcUnavailableException(String message) {
        super(message);
    }

    public OidcUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
