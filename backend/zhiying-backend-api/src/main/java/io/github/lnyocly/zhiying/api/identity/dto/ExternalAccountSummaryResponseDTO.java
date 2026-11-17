package io.github.lnyocly.zhiying.api.identity.dto;

/**
 * 登录方式自助接口的外部身份条目（设计 §7）。`linkedAt` / `lastLoginAt` 是 ISO-8601 UTC 字符串，
 * 后者可为 null；所属提供方已停用时照常列出。
 */
public record ExternalAccountSummaryResponseDTO(
        String id,
        String providerCode,
        String providerName,
        String linkedAt,
        String lastLoginAt
) {
}
