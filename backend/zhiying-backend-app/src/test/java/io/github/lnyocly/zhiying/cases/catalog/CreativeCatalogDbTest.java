package io.github.lnyocly.zhiying.cases.catalog;

import io.github.lnyocly.zhiying.domain.catalog.adapter.repository.CreativeCatalogRepository;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 创意目录实库契约测试：
 * 1. recent() 按 item_id 去重并按最近使用时间倒序返回，重复使用同一条目不出现重复卡片；
 * 2. recent() 仅返回 active 且 official 或本人的条目，过滤 hidden 与他人私有风格；
 * 3. recordUsage 事务内原子写入 usage 并递增 usage_count。
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class CreativeCatalogDbTest {

    private static final String SUFFIX = UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    private static final String USER_A = "usr_cata_" + SUFFIX;
    private static final String USER_B = "usr_catb_" + SUFFIX;
    private static final String FX_A = "cat_fxa_" + SUFFIX;
    private static final String FX_B = "cat_fxb_" + SUFFIX;
    private static final String FX_HIDDEN = "cat_hid_" + SUFFIX;
    private static final String MINE = "cat_min_" + SUFFIX;
    private static final String OTHER = "cat_oth_" + SUFFIX;

    @Autowired
    UserRepository users;

    @Autowired
    CreativeCatalogRepository catalog;

    @Autowired
    JdbcTemplate jdbc;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from creative_catalog_usage where user_id in (?, ?)", USER_A, USER_B);
        jdbc.update("delete from creative_catalog_favorite where user_id in (?, ?)", USER_A, USER_B);
        jdbc.update("delete from creative_catalog_item where id in (?, ?, ?, ?, ?)",
                FX_A, FX_B, FX_HIDDEN, MINE, OTHER);
        jdbc.update("delete from identity_user where id in (?, ?)", USER_A, USER_B);
    }

    @Test
    void recentDeduplicatesRepeatedUsageAndFiltersInvisibleItems() {
        Instant base = Instant.now();
        users.insert(new UserEntity(USER_A, USER_A + "@test.io", USER_A + "@test.io", "A", "active", base, base));
        users.insert(new UserEntity(USER_B, USER_B + "@test.io", USER_B + "@test.io", "B", "active", base, base));

        catalog.upsert(item(FX_A, "style_preset", "official", "active"), base);
        catalog.upsert(item(FX_B, "style_preset", "official", "active"), base);
        catalog.upsert(item(FX_HIDDEN, "style_preset", "official", "hidden"), base);
        catalog.upsert(item(MINE, "style_preset", USER_A, "active"), base);
        catalog.upsert(item(OTHER, "style_preset", USER_B, "active"), base);

        // FX_A 使用两次（t+1s、t+3s），FX_B 在中间（t+2s），MINE 最新（t+4s）
        catalog.recordUsage("cus_1_" + SUFFIX, USER_A, FX_A, null, null, base.plusSeconds(1));
        catalog.recordUsage("cus_2_" + SUFFIX, USER_A, FX_B, null, null, base.plusSeconds(2));
        catalog.recordUsage("cus_3_" + SUFFIX, USER_A, FX_A, null, null, base.plusSeconds(3));
        catalog.recordUsage("cus_4_" + SUFFIX, USER_A, MINE, null, null, base.plusSeconds(4));
        // 即使历史残留了对隐藏项/他人私有项的 usage 记录，recent() 也必须过滤
        catalog.recordUsage("cus_5_" + SUFFIX, USER_A, FX_HIDDEN, null, null, base.plusSeconds(5));
        catalog.recordUsage("cus_6_" + SUFFIX, USER_A, OTHER, null, null, base.plusSeconds(6));

        List<String> recentIds = catalog.recent("style_preset", USER_A, 10).stream()
                .map(CreativeCatalogRepository.Item::id)
                .toList();
        assertEquals(List.of(MINE, FX_A, FX_B), recentIds);
        assertEquals(2L, catalog.find(FX_A, USER_A).usageCount());
        assertEquals(1L, catalog.find(FX_B, USER_A).usageCount());
    }

    private static CreativeCatalogRepository.Item item(String id, String kind, String authorId, String status) {
        return new CreativeCatalogRepository.Item(
                id, kind, "名称-" + id, null, "{}", authorId, authorId,
                true, "[]", 100, 0L, status, null, false);
    }
}
