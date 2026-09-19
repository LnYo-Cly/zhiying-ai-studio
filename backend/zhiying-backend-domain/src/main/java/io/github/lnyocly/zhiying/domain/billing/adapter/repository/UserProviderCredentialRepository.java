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

    /** 按 (owner, platform) upsert；返回落库后的行。 */
    UserProviderCredential save(UserProviderCredential credential);

    boolean delete(String ownerUserId, String platformCode);
}
