package io.github.lnyocly.zhiying.domain.identity.model;

/**
 * ID Token 验签失败的唯一信号：签名、算法、claim 任一不通过都归到这里，
 * 对外统一映射 401 `oidc_id_token_invalid`（§3.4）。
 */
public class OidcIdTokenInvalidException extends RuntimeException {

    public OidcIdTokenInvalidException(String message) {
        super(message);
    }

    public OidcIdTokenInvalidException(String message, Throwable cause) {
        super(message, cause);
    }
}
