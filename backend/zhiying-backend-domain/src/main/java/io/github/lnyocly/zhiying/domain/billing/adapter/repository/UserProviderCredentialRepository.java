package io.github.lnyocly.zhiying.domain.billing.adapter.repository;

import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;

import java.util.List;
import java.util.Optional;

/**
 * 用户级 BYOK 凭据仓储。所有读写都以 ownerUserId 为属主边界——
 * 调用方只能触达自己的凭据，越权读写直接落空而非抛错。
 */
public interface UserProviderCredentialRepository {

    List<UserProviderCredential> listByOwner(String ownerUserId);

    Optional<UserProviderCredential> find(String ownerUserId, String platformCode);

    /** 用户启用的凭据（resolver 三级路由的用户级来源）。 */
    List<UserProviderCredential> listEnabledByOwner(String ownerUserId);

    /**
     * 该用户已启用凭据覆盖的平台码集——credentialReady 与计费旁路的判据。
     * 这是消费侧视图：生产实现在 {@code byok_enabled} 未开放时返回空集
     * （凭据行保留不删，消费停止）；默认实现与测试桩只按存储 enabled 统计。
     */
    default java.util.Set<String> enabledPlatformCodes(String ownerUserId) {
        if (ownerUserId == null || ownerUserId.isBlank()) return java.util.Set.of();
        java.util.Set<String> codes = new java.util.HashSet<>();
        for (UserProviderCredential credential : listEnabledByOwner(ownerUserId)) {
            if (credential != null && credential.platformCode() != null) {
                codes.add(credential.platformCode());
            }
        }
        return java.util.Set.copyOf(codes);
    }

    /**
     * 该用户已配置凭据的平台码集（含停用行）——BYOK 目录条目常驻判据：
     * 条目以「凭据存在性」归入我的模型（catalogScope=user），credentialReady
     * 再看 enabledPlatformCodes。同为消费侧视图：生产实现在 {@code byok_enabled}
     * 未开放时返回空集（旗标关闭回到平台域）；默认实现与测试桩按存储行统计。
     */
    default java.util.Set<String> configuredPlatformCodes(String ownerUserId) {
        if (ownerUserId == null || ownerUserId.isBlank()) return java.util.Set.of();
        java.util.Set<String> codes = new java.util.HashSet<>();
        for (UserProviderCredential credential : listByOwner(ownerUserId)) {
            if (credential != null && credential.platformCode() != null) {
                codes.add(credential.platformCode());
            }
        }
        return java.util.Set.copyOf(codes);
    }

    /** 按 (owner, platform) upsert；返回落库后的行。 */
    UserProviderCredential save(UserProviderCredential credential);

    boolean delete(String ownerUserId, String platformCode);
}
