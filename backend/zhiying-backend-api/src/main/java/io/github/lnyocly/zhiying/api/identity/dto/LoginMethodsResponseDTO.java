package io.github.lnyocly.zhiying.api.identity.dto;

import java.util.List;

/**
 * `GET /api/v1/auth/login-methods`（设计 §7）。`password` 只看凭证行是否存在；
 * `canUnlink` 是 §4.5 的「最后一种登录方式」保护结论，额外把「密码在强制 SSO 域里不可用」算进去。
 */
public record LoginMethodsResponseDTO(
        boolean password,
        boolean canUnlink,
        List<ExternalAccountSummaryResponseDTO> externalAccounts
) {
}
