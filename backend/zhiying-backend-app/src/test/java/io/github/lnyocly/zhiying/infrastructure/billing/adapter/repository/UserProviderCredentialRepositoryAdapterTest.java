package io.github.lnyocly.zhiying.infrastructure.billing.adapter.repository;

import io.github.lnyocly.zhiying.infrastructure.billing.dao.IUserProviderCredentialDao;
import io.github.lnyocly.zhiying.infrastructure.billing.dao.po.UserProviderCredentialPO;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * BYOK 消费侧覆盖集（enabledPlatformCodes）的 entitlement 门禁：
 * byok_enabled 关闭 → 覆盖集为空（catalogScope/计费旁路判官方域）；
 * 凭据行保留不删——listEnabledByOwner/listByOwner 存储真值不变。
 */
class UserProviderCredentialRepositoryAdapterTest {

    private final FakeUserCredentialDao dao = new FakeUserCredentialDao();

    private UserProviderCredentialRepositoryAdapter repo(boolean byokEntitled) {
        return new UserProviderCredentialRepositoryAdapter(dao, (userId, flag) -> byokEntitled);
    }

    @Test
    void enabledPlatformCodesListsCoveredPlatformsWhenEntitled() {
        dao.add(credential("u1", "chatfire", true));
        dao.add(credential("u1", "agnes", false));

        Set<String> codes = repo(true).enabledPlatformCodes("u1");

        assertEquals(Set.of("chatfire"), codes);
    }

    @Test
    void configuredPlatformCodesIncludesDisabledRowsWhenEntitled() {
        // 常驻判据看凭据存在性：停用行仍计入 configured 集——条目留在「我的模型」。
        dao.add(credential("u1", "chatfire", true));
        dao.add(credential("u1", "agnes", false));

        assertEquals(Set.of("chatfire", "agnes"), repo(true).configuredPlatformCodes("u1"));
    }

    @Test
    void configuredPlatformCodesIsEmptyWhenByokClosed() {
        // 旗标关闭：常驻集同步判空——目录回到官方域、计费归属平台。
        dao.add(credential("u1", "chatfire", true));

        assertTrue(repo(false).configuredPlatformCodes("u1").isEmpty());
    }

    @Test
    void enabledPlatformCodesIsEmptyWhenByokClosedButRowsSurvive() {
        dao.add(credential("u1", "chatfire", true));

        UserProviderCredentialRepositoryAdapter repo = repo(false);

        assertTrue(repo.enabledPlatformCodes("u1").isEmpty());
        // 存量凭据行仍在：存储真值不被门禁改写，flag 回开即恢复消费。
        assertEquals(1, repo.listEnabledByOwner("u1").size());
        assertEquals("chatfire", repo.listByOwner("u1").get(0).platformCode());
    }

    private static UserProviderCredentialPO credential(String owner, String platformCode, boolean enabled) {
        UserProviderCredentialPO po = new UserProviderCredentialPO();
        po.setCredentialId("uc_" + owner + "_" + platformCode);
        po.setOwnerUserId(owner);
        po.setPlatformCode(platformCode);
        po.setSecretCiphertext("cipher");
        po.setSecretLast4("1234");
        po.setEnabled(enabled);
        po.setCreatedAt(Instant.now());
        po.setUpdatedAt(Instant.now());
        return po;
    }

    private static final class FakeUserCredentialDao implements IUserProviderCredentialDao {
        private final List<UserProviderCredentialPO> rows = new ArrayList<>();

        void add(UserProviderCredentialPO po) { rows.add(po); }

        public List<UserProviderCredentialPO> listByOwner(String ownerUserId) {
            return rows.stream().filter(r -> r.getOwnerUserId().equals(ownerUserId)).toList();
        }

        public UserProviderCredentialPO find(String ownerUserId, String platformCode) {
            return rows.stream()
                    .filter(r -> r.getOwnerUserId().equals(ownerUserId) && r.getPlatformCode().equals(platformCode))
                    .findFirst().orElse(null);
        }

        public List<UserProviderCredentialPO> listEnabledByOwner(String ownerUserId) {
            return rows.stream()
                    .filter(r -> r.getOwnerUserId().equals(ownerUserId) && r.isEnabled()).toList();
        }

        public int upsert(UserProviderCredentialPO entity) { return 0; }
        public int delete(String ownerUserId, String platformCode) { return 0; }
    }
}
