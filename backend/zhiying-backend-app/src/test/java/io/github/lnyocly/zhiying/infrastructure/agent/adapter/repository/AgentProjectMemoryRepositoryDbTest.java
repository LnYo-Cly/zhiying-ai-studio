package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ProjectMemorySettingsRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Y3-PR3 / G6 真库契约（PostgreSQL + pg_trgm，Flyway V73）：
 * <ul>
 *   <li>{@code create extension pg_trgm} 与建表/三个索引能被 Flyway 正常执行；</li>
 *   <li>{@code (project_id, text_hash)} 唯一索引让重复写入返回 0（幂等）；</li>
 *   <li>软删后检索与列表立即不可见；</li>
 *   <li>A 项目的记忆在 B 项目里检索不到（租户隔离）；</li>
 *   <li>{@code text % query} + {@code similarity >= 0.2} 的阈值与排序；</li>
 *   <li>清空与 30 天物理清理。</li>
 * </ul>
 * 需要本机 PostgreSQL（默认 {@code jdbc:postgresql://localhost:5432/zhiying}）；空库验证方式见 closeout。
 */
@SpringBootTest(properties = {
        "zhiying.composer.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
@Transactional
class AgentProjectMemoryRepositoryDbTest {

    private static final String PROJECT_A = "prj_pr3_mem_a";
    private static final String PROJECT_B = "prj_pr3_mem_b";
    private static final String USER = "usr_pr3_mem";

    @Autowired AgentProjectMemoryRepository memories;
    @Autowired ProjectMemorySettingsRepository settings;
    @Autowired JdbcTemplate jdbc;

    @BeforeEach
    void seed() {
        Integer existing = jdbc.queryForObject("select count(*) from identity_user where id = ?",
                Integer.class, USER);
        if (existing != null && existing == 0) {
            jdbc.update("""
                    insert into identity_user (id, email, email_normalized, display_name, status,
                                               created_at, updated_at)
                    values (?, ?, ?, ?, 'active', now(), now())
                    """, USER, "pr3@example.test", "pr3@example.test", "PR3");
        }
        for (String project : List.of(PROJECT_A, PROJECT_B)) {
            if (jdbc.queryForObject("select count(*) from studio_project where id = ?", Integer.class, project) == 0) {
                jdbc.update("""
                        insert into studio_project (id, owner_user_id, title, description, status,
                                                    created_at, updated_at)
                        values (?, ?, ?, null, 'active', now(), now())
                        """, project, USER, project);
            }
        }
    }

    @Test
    void duplicateTextIsRejectedByTheUniqueIndex() {
        assertEquals(1, memories.insert(memory(PROJECT_A, "林澈：雨夜侦探，惯用左手")));
        assertEquals(0, memories.insert(memory(PROJECT_A, "林澈：雨夜侦探，惯用左手")));
        assertEquals(1, memories.countActive(PROJECT_A));
    }

    @Test
    void softDeletedRowsDisappearFromSearchAndList() {
        memories.insert(memory(PROJECT_A, "林澈：雨夜侦探，惯用左手"));
        AgentProjectMemoryEntity kept = memory(PROJECT_A, "视觉基调：蓝紫霓虹背光");
        memories.insert(kept);

        assertEquals(1, memories.search(PROJECT_A, null, "林澈 雨夜侦探", 5).size());
        assertEquals(1, memories.softDelete(PROJECT_A, kept.getId(), Instant.now()));

        assertTrue(memories.listRecent(PROJECT_A, null, 10).stream()
                .noneMatch(row -> row.getId().equals(kept.getId())));
        assertTrue(memories.search(PROJECT_A, null, "蓝紫霓虹背光", 5).isEmpty());
        assertEquals(1, memories.countActive(PROJECT_A));
        // 软删后同一文本可以重新沉淀（唯一索引是 partial）
        assertEquals(1, memories.insert(memory(PROJECT_A, "视觉基调：蓝紫霓虹背光")));
    }

    @Test
    void projectAIsInvisibleFromProjectB() {
        memories.insert(memory(PROJECT_A, "林澈：雨夜侦探，惯用左手"));

        assertTrue(memories.search(PROJECT_B, null, "林澈 雨夜侦探", 5).isEmpty());
        assertTrue(memories.listRecent(PROJECT_B, null, 10).isEmpty());
        assertEquals(1, memories.listRecent(PROJECT_A, null, 10).size());
    }

    @Test
    void searchUsesSimilarityThresholdAndOrdersByScore() {
        memories.insert(memory(PROJECT_A, "林澈：雨夜侦探，惯用左手，不抽烟"));
        memories.insert(memory(PROJECT_A, "场景：雨夜天台，蓝紫霓虹背光"));

        List<AgentProjectMemoryEntity> found = memories.search(PROJECT_A, null, "林澈：雨夜侦探，惯用左手", 5);

        assertFalse(found.isEmpty());
        assertEquals("character", found.get(0).getKind());
        assertTrue(found.get(0).getScore() > 0.5d);
        assertEquals(0.2d, AgentProjectMemoryRepositoryAdapter.MIN_SIMILARITY);
        assertTrue(found.stream().allMatch(row -> row.getScore() != null && row.getScore() >= 0.2d));
        // 阈值确实落在事务里：set local 生效（连接池不会留下 0.2 的全局副作用）。
        assertEquals("0.2", jdbc.queryForObject(
                "select current_setting('pg_trgm.similarity_threshold')", String.class));
        // 阈值确实挡住了不相关文本
        assertTrue(memories.search(PROJECT_A, null, "完全无关的一句话", 5).isEmpty());
        // kind 过滤
        assertTrue(memories.search(PROJECT_A, "style", "林澈：雨夜侦探，惯用左手", 5).isEmpty());
    }

    @Test
    void clearAllAndPurge() {
        memories.insert(memory(PROJECT_A, "林澈：雨夜侦探，惯用左手"));
        memories.insert(memory(PROJECT_A, "场景：雨夜天台，蓝紫霓虹背光"));

        assertEquals(2, memories.softDeleteAll(PROJECT_A, Instant.now()));
        assertEquals(0, memories.countActive(PROJECT_A));
        assertTrue(memories.listRecent(PROJECT_A, null, 10).isEmpty());

        // 30 天物理清理：只清到期的软删行（deleted_at < cutoff）。
        assertEquals(0, memories.purgeDeletedBefore(Instant.now().minus(1, ChronoUnit.DAYS)));
        assertEquals(2, memories.purgeDeletedBefore(Instant.now().plus(31, ChronoUnit.DAYS)));
    }

    @Test
    void agentMemorySwitchDefaultsToEnabledAndIsWritable() {
        assertTrue(settings.isEnabled(PROJECT_A));

        assertEquals(1, settings.updateEnabled(PROJECT_A, false, Instant.now()));
        assertFalse(settings.isEnabled(PROJECT_A));
    }

    private static AgentProjectMemoryEntity memory(String projectId, String text) {
        Instant now = Instant.now();
        AgentProjectMemoryEntity memory = new AgentProjectMemoryEntity();
        memory.setId("mem_" + java.util.UUID.randomUUID().toString().replace("-", ""));
        memory.setProjectId(projectId);
        memory.setWorkspaceId(projectId);
        memory.setUserId(USER);
        memory.setKind(text.startsWith("场景") ? "scene" : text.startsWith("视觉") ? "style" : "character");
        memory.setText(text);
        memory.setConfidence(0.9d);
        memory.setSourceRunId("run_pr3");
        memory.setSourceSessionId(null);
        memory.setTextHash(sha256(text));
        memory.setCreatedAt(now);
        memory.setUpdatedAt(now);
        return memory;
    }

    /** 与 {@code StudioMemoryCandidates.hash} 同口径：归一化文本的 SHA-256 十六进制。 */
    private static String sha256(String text) {
        try {
            byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                    .digest(text.strip().replaceAll("\\s+", " ")
                            .getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(digest);
        } catch (java.security.NoSuchAlgorithmException missing) {
            throw new IllegalStateException(missing);
        }
    }
}
