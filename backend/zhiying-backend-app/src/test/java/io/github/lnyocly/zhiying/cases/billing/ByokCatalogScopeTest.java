package io.github.lnyocly.zhiying.cases.billing;

import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * BYOK 目录域谓词：全或无——模型全部 enabled 路由平台都被该用户启用凭据覆盖才属
 * user 域（catalogScope=user、不计平台积分）。部分覆盖会让未覆盖渠道回落平台密钥，
 * 免积分即成算力泄漏，故恒为官方域。
 */
class ByokCatalogScopeTest {

    @Test
    void allRoutePlatformsCoveredIsUserScoped() {
        Map<String, Set<String>> routes = Map.of("m1", Set.of("grok", "agnes"));
        assertTrue(ByokCatalogScope.userScoped("m1", routes, Set.of("grok", "agnes", "chatfire")));
    }

    @Test
    void singleRouteModelCoveredIsUserScoped() {
        Map<String, Set<String>> routes = Map.of("m1", Set.of("grok"));
        assertTrue(ByokCatalogScope.userScoped("m1", routes, Set.of("grok")));
    }

    @Test
    void partialCoverageStaysOfficial() {
        Map<String, Set<String>> routes = Map.of("m1", Set.of("grok", "agnes"));
        assertFalse(ByokCatalogScope.userScoped("m1", routes, Set.of("grok")));
    }

    @Test
    void modelWithoutEnabledRoutesStaysOfficial() {
        Map<String, Set<String>> routes = Map.of("other", Set.of("grok"));
        assertFalse(ByokCatalogScope.userScoped("m1", routes, Set.of("grok")));
    }

    @Test
    void emptyRouteSetStaysOfficial() {
        assertFalse(ByokCatalogScope.userScoped("m1", Map.of("m1", Set.of()), Set.of("grok")));
    }

    @Test
    void nullAndEmptyInputsStayOfficial() {
        assertFalse(ByokCatalogScope.userScoped(null, Map.of("m1", Set.of("grok")), Set.of("grok")));
        assertFalse(ByokCatalogScope.userScoped("m1", null, Set.of("grok")));
        assertFalse(ByokCatalogScope.userScoped("m1", Map.of("m1", Set.of("grok")), Set.of()));
        assertFalse(ByokCatalogScope.userScoped("m1", Map.of("m1", Set.of("grok")), null));
    }

    @Test
    void residentFollowsConfiguredRowsIncludingDisabled() {
        // 常驻判据看「凭据存在性」：configured 集（含停用行）全覆盖即常驻——
        // 凭据停用不撤条目，凭据删除才撤出（删除=回到官方域的显式切换）。
        Map<String, Set<String>> routes = Map.of("m1", Set.of("grok", "agnes"));
        assertTrue(ByokCatalogScope.resident("m1", routes, Set.of("grok", "agnes")));
        assertFalse(ByokCatalogScope.resident("m1", routes, Set.of("grok")));
        assertFalse(ByokCatalogScope.resident("m1", routes, Set.of()));
        assertFalse(ByokCatalogScope.resident("m1", null, Set.of("grok", "agnes")));
        assertFalse(ByokCatalogScope.resident(null, routes, Set.of("grok", "agnes")));
    }
}
