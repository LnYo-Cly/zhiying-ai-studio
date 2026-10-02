package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.model.UserProviderCredential;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * BYOK 目录域打标（dec_5AD7D15A 派生覆盖）：catalogScope=user 只在模型全部
 * enabled 路由平台都被该用户启用凭据覆盖时出现；部分覆盖/无凭据/他人凭据恒为官方域。
 */
class StudioAgentByokCatalogTest {

    private StudioAgentCaseImpl service(ModelCatalogRepository catalog,
                                        UserProviderCredentialRepository credentials) {
        return new StudioAgentCaseImpl(() -> "user-1", null, null, null, null, catalog, credentials,
                null, null, null, null, null, null, null, null, new ObjectMapper(), null);
    }

    @Test
    void coveredModelIsMarkedUserScope() {
        List<ModelCatalogItemResponseDTO> items =
                service(new FakeCatalog(Map.of("chat-model", Set.of("glm"))),
                        new FakeCredentials(key("user-1", "glm"))).listModels("chat");

        assertEquals("user", items.get(0).metadata().get("catalogScope"));
        assertEquals(Boolean.TRUE, items.get(0).credentialReady());
    }

    @Test
    void disabledCredentialKeepsEntryResidentButNotReady() {
        // 条目常驻看凭据存在性：停用行仍把条目留在「我的模型」，credentialReady=false 禁用并引导设置。
        List<ModelCatalogItemResponseDTO> items =
                service(new FakeCatalog(Map.of("chat-model", Set.of("glm"))),
                        new FakeCredentials(key("user-1", "glm", false))).listModels("chat");

        assertEquals("user", items.get(0).metadata().get("catalogScope"));
        assertEquals(Boolean.FALSE, items.get(0).credentialReady());
    }

    @Test
    void uncoveredModelStaysOfficial() {
        List<ModelCatalogItemResponseDTO> items =
                service(new FakeCatalog(Map.of("chat-model", Set.of("glm"))),
                        new FakeCredentials()).listModels("chat");

        assertNull(items.get(0).metadata().get("catalogScope"));
        assertNull(items.get(0).credentialReady());
    }

    @Test
    void partiallyCoveredModelStaysOfficial() {
        // 只配置部分路由平台 → 不是 BYOK 常驻条目：官方域、照常标价，不显 credentialReady。
        List<ModelCatalogItemResponseDTO> items =
                service(new FakeCatalog(Map.of("chat-model", Set.of("glm", "agnes"))),
                        new FakeCredentials(key("user-1", "glm"))).listModels("chat");

        assertNull(items.get(0).metadata().get("catalogScope"));
        assertNull(items.get(0).credentialReady());
    }

    @Test
    void otherUsersCredentialDoesNotMarkCatalog() {
        // 凭据按 owner 隔离——user-2 的凭据不能影响 user-1 的目录域。
        List<ModelCatalogItemResponseDTO> items =
                service(new FakeCatalog(Map.of("chat-model", Set.of("glm"))),
                        new FakeCredentials(key("user-2", "glm"))).listModels("chat");

        assertNull(items.get(0).metadata().get("catalogScope"));
        assertNull(items.get(0).credentialReady());
    }

    private static UserProviderCredential key(String owner, String platformCode) {
        return key(owner, platformCode, true);
    }

    private static UserProviderCredential key(String owner, String platformCode, boolean enabled) {
        return new UserProviderCredential("uc-" + platformCode, owner, platformCode, null,
                "cipher", "1234", enabled, Instant.now(), Instant.now());
    }

    private static final class FakeCatalog implements ModelCatalogRepository {
        private final Map<String, Set<String>> routePlatforms;

        private FakeCatalog(Map<String, Set<String>> routePlatforms) {
            this.routePlatforms = routePlatforms;
        }

        public List<Map<String, Object>> listEnabled(String modality) {
            Map<String, Object> row = new HashMap<>();
            row.put("id", "chat-model");
            row.put("modality", "chat");
            row.put("providerId", "glm-main");
            row.put("protocol", "openai_chat_completions");
            row.put("displayName", "chat-model");
            row.put("contextWindowTokens", 128000);
            row.put("supportsVision", false);
            row.put("supportsTools", true);
            row.put("enabled", true);
            row.put("metadataJson", "{}");
            return List.of(row);
        }

        public Map<String, Object> findById(String id) {
            return listEnabled("chat").get(0);
        }

        public Map<String, Set<String>> enabledRoutePlatformCodes() {
            return routePlatforms;
        }
    }

    private static final class FakeCredentials implements UserProviderCredentialRepository {
        private final List<UserProviderCredential> rows;

        private FakeCredentials(UserProviderCredential... rows) {
            this.rows = List.of(rows);
        }

        public List<UserProviderCredential> listByOwner(String ownerUserId) {
            return rows.stream().filter(c -> c.ownerUserId().equals(ownerUserId)).toList();
        }

        public Optional<UserProviderCredential> find(String ownerUserId, String platformCode) {
            return rows.stream()
                    .filter(c -> c.ownerUserId().equals(ownerUserId) && c.platformCode().equals(platformCode))
                    .findFirst();
        }

        public List<UserProviderCredential> listEnabledByOwner(String ownerUserId) {
            return rows.stream().filter(c -> c.ownerUserId().equals(ownerUserId) && c.enabled()).toList();
        }

        public UserProviderCredential save(UserProviderCredential credential) {
            return credential;
        }

        public boolean delete(String ownerUserId, String platformCode) {
            return false;
        }
    }
}
