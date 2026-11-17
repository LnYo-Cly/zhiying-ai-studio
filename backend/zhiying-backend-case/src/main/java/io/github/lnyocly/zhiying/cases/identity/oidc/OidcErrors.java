package io.github.lnyocly.zhiying.cases.identity.oidc;

/**
 * 失败时只允许跳 `/login?oidcError=<枚举>`，枚举值只来自这里（§6.1 第 2 条）。
 * IdP 返回的 `error`/`error_description` 是不可信输入，永远不拼接进 URL，也不落日志。
 */
public final class OidcErrors {

    public static final String ACCOUNT_NOT_LINKED = "account_not_linked";
    public static final String IDENTITY_TAKEN = "identity_taken";
    public static final String IDP_ERROR = "idp_error";
    /** Y6-PR2 新增的唯一一个枚举（设计 §4.3）：邮箱域不在 {@code allowed_email_domains} 里。 */
    public static final String EMAIL_DOMAIN_NOT_ALLOWED = "oidc_email_domain_not_allowed";

    private OidcErrors() {
    }

    public static String loginRedirect(String error) {
        return "/login?oidcError=" + error;
    }
}
