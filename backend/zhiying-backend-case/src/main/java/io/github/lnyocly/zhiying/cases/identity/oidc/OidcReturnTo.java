package io.github.lnyocly.zhiying.cases.identity.oidc;

/**
 * 回跳目标的服务端校验（§3.3/§6.1），规则与前端 `sanitizeReturnTo` 完全一致：
 * 必须以 `/` 开头、不以 `//` 开头、不含 `\`、不含 &lt; 0x20 的控制字符；不合法回落 `/`。
 * <p>后端一份 + 前端两份是已知重复（设计 §1.6），收敛留给 PR3。
 */
public final class OidcReturnTo {

    private OidcReturnTo() {
    }

    public static String sanitize(String returnTo) {
        if (returnTo == null || returnTo.isEmpty()) {
            return "/";
        }
        if (!returnTo.startsWith("/") || returnTo.startsWith("//") || returnTo.indexOf('\\') >= 0) {
            return "/";
        }
        for (int i = 0; i < returnTo.length(); i++) {
            if (returnTo.charAt(i) < 0x20) {
                return "/";
            }
        }
        return returnTo;
    }
}
