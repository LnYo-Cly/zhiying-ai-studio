package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 真库验证 IAssetDao.listByProjectAndIds 与 IAssetFileDao.listByAssets 的 SQL 映射、软删隔离与排序。 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class AssetBatchLookupDbTest {

    private static final String SUFFIX = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    private static final String OWNER = "usr_ab_" + SUFFIX;
    private static final String PROJECT_A = "prj_aba_" + SUFFIX;
    private static final String PROJECT_B = "prj_abb_" + SUFFIX;
    private static final String ASSET_1 = "ast_ab1_" + SUFFIX;
    private static final String ASSET_2 = "ast_ab2_" + SUFFIX;
    private static final String ASSET_DELETED = "ast_abd_" + SUFFIX;
    private static final String ASSET_OTHER = "ast_abo_" + SUFFIX;
    private static final String FILE_1_ORIG = "asf_ab1o_" + SUFFIX;
    private static final String FILE_1_PREV = "asf_ab1p_" + SUFFIX;
    private static final String FILE_2_ORIG = "asf_ab2o_" + SUFFIX;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    AssetRepository assets;

    @Autowired
    AssetFileRepository files;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from library_asset_file where id in (?,?,?)", FILE_1_ORIG, FILE_1_PREV, FILE_2_ORIG);
        jdbc.update("delete from library_asset where id in (?,?,?,?)", ASSET_1, ASSET_2, ASSET_DELETED, ASSET_OTHER);
        jdbc.update("delete from studio_project where id in (?,?)", PROJECT_A, PROJECT_B);
        jdbc.update("delete from identity_user where id = ?", OWNER);
    }

    @Test
    void batchQueriesRespectProjectScopeSoftDeleteAndChronologicalFileOrder() {
        Instant base = Instant.parse("2026-12-05T12:00:00Z");
        Timestamp t0 = Timestamp.from(base);
        Timestamp t1 = Timestamp.from(base.plusSeconds(1));
        Timestamp t2 = Timestamp.from(base.plusSeconds(2));

        jdbc.update("insert into identity_user (id, email, email_normalized, display_name, status, created_at, updated_at) values (?,?,?,?,?,?,?)",
                OWNER, OWNER + "@test.io", OWNER + "@test.io", "batch owner", "active", t0, t0);
        jdbc.update("insert into studio_project (id, owner_user_id, title, created_at, updated_at) values (?,?,?,?,?)",
                PROJECT_A, OWNER, "project A", t0, t0);
        jdbc.update("insert into studio_project (id, owner_user_id, title, created_at, updated_at) values (?,?,?,?,?)",
                PROJECT_B, OWNER, "project B", t0, t0);
        jdbc.update("insert into library_asset (id, project_id, owner_user_id, type, name, created_at, updated_at, deleted_at) values (?,?,?,?,?,?,?,?)",
                ASSET_1, PROJECT_A, OWNER, "reference_image", "A1", t0, t0, null);
        jdbc.update("insert into library_asset (id, project_id, owner_user_id, type, name, created_at, updated_at, deleted_at) values (?,?,?,?,?,?,?,?)",
                ASSET_2, PROJECT_A, OWNER, "character", "A2", t0, t0, null);
        jdbc.update("insert into library_asset (id, project_id, owner_user_id, type, name, created_at, updated_at, deleted_at) values (?,?,?,?,?,?,?,?)",
                ASSET_DELETED, PROJECT_A, OWNER, "scene", "Deleted", t0, t0, t1);
        jdbc.update("insert into library_asset (id, project_id, owner_user_id, type, name, created_at, updated_at, deleted_at) values (?,?,?,?,?,?,?,?)",
                ASSET_OTHER, PROJECT_B, OWNER, "scene", "OtherProject", t0, t0, null);
        jdbc.update("insert into library_asset_file (id, asset_id, kind, storage_uri, checksum_sha256, size_bytes, original_filename, content_type, created_at) values (?,?,?,?,?,?,?,?,?)",
                FILE_1_PREV, ASSET_1, "preview", "storage://p1", "h1p", 64L, "a1-prev.png", "image/png", t2);
        jdbc.update("insert into library_asset_file (id, asset_id, kind, storage_uri, checksum_sha256, size_bytes, original_filename, content_type, created_at) values (?,?,?,?,?,?,?,?,?)",
                FILE_1_ORIG, ASSET_1, "original", "storage://o1", "h1o", 128L, "a1.png", "image/png", t1);
        jdbc.update("insert into library_asset_file (id, asset_id, kind, storage_uri, checksum_sha256, size_bytes, original_filename, content_type, created_at) values (?,?,?,?,?,?,?,?,?)",
                FILE_2_ORIG, ASSET_2, "original", "storage://o2", "h2o", 256L, "a2.png", "image/png", t1);

        Map<String, AssetEntity> found = assets.findByProjectAndIds(
                PROJECT_A, List.of(ASSET_1, ASSET_2, ASSET_DELETED, ASSET_OTHER, ASSET_1));
        assertEquals(2, found.size());
        assertEquals("A1", found.get(ASSET_1).getName());
        assertEquals("A2", found.get(ASSET_2).getName());
        assertFalse(found.containsKey(ASSET_DELETED), "软删资产不得返回");
        assertFalse(found.containsKey(ASSET_OTHER), "跨项目资产不得返回");

        Map<String, List<AssetFileEntity>> grouped = files.listByAssets(List.of(ASSET_1, ASSET_2, ASSET_1));
        assertEquals(2, grouped.size());
        assertEquals(List.of(FILE_1_ORIG, FILE_1_PREV),
                grouped.get(ASSET_1).stream().map(AssetFileEntity::getId).toList(),
                "单资产内应保持 created_at 正序");
        assertEquals(List.of(FILE_2_ORIG),
                grouped.get(ASSET_2).stream().map(AssetFileEntity::getId).toList());
        assertTrue(files.listByAssets(List.of()).isEmpty());
    }
}
