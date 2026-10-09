package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.repository.LibraryObjectRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * V65 回归:对象行归零回收时,引用行不得再用 FK 挡住对象行删除。
 *
 * 缺陷现场:资产删除是软删(library_asset.deleted_at),library_asset_file 行留存;
 * AssetCaseImpl.releaseObjectReferences 在活引用归零后于提交后回调里调
 * deleteByHashAndUri 删 library_object 行。V62 把 object_hash 建成 on delete restrict,
 * 于是该删除抛 DataIntegrityViolationException → 删除资产接口 500,且此时
 * storage.delete 已先执行(物理对象没了、行卡在 status='deleting')。
 *
 * 既有 AssetObjectModelTest 用无 FK 的 fake,所以缺陷一直不可见;本测试跑真库、
 * 调真实生产方法,直接钉住这条 schema 契约。
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class AssetObjectReclaimDbTest {

    private static final String SUFFIX = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    private static final String OWNER = "usr_v65_" + SUFFIX;
    private static final String PROJECT = "prj_v65_" + SUFFIX;
    private static final String ASSET = "ast_v65_" + SUFFIX;
    private static final String FILE = "asf_v65_" + SUFFIX;
    private static final String HASH = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".substring(0, 63) + SUFFIX.charAt(0);
    private static final String URI = "storage://projects/" + PROJECT + "/assets/" + ASSET + "/original/v65.png";

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    LibraryObjectRepository objects;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from library_asset_file where asset_id = ?", ASSET);
        jdbc.update("delete from library_object where content_hash = ?", HASH);
        jdbc.update("delete from library_asset where id = ?", ASSET);
        jdbc.update("delete from studio_project where id = ?", PROJECT);
        jdbc.update("delete from identity_user where id = ?", OWNER);
    }

    /** 播种:owner → project → 已软删资产 → 对象行 → 仍存在的引用行。 */
    private void seedReclaimedObject() {
        Timestamp now = Timestamp.from(Instant.now());
        jdbc.update("insert into identity_user (id, email, email_normalized, display_name, status, created_at, updated_at) values (?,?,?,?,?,?,?)",
                OWNER, OWNER + "@test.io", OWNER + "@test.io", "v65 owner", "active", now, now);
        jdbc.update("insert into studio_project (id, owner_user_id, title, created_at, updated_at) values (?,?,?,?,?)",
                PROJECT, OWNER, "v65 project", now, now);
        // 资产已软删:这正是「活引用归零」的判据,而它的文件行还在。
        jdbc.update("insert into library_asset (id, project_id, owner_user_id, type, name, created_at, updated_at, deleted_at) values (?,?,?,?,?,?,?,?)",
                ASSET, PROJECT, OWNER, "reference_image", "v65.png", now, now, now);
        jdbc.update("insert into library_object (content_hash, storage_uri, size_bytes, content_type, status, created_at) values (?,?,?,?,?,?)",
                HASH, URI, 128L, "image/png", "ready", now);
        jdbc.update("insert into library_asset_file (id, asset_id, kind, storage_uri, checksum_sha256, object_hash, size_bytes, original_filename, created_at) values (?,?,?,?,?,?,?,?,?)",
                FILE, ASSET, "original", URI, HASH, HASH, 128L, "v65.png", now);
    }

    @Test
    void reclaimDeletesObjectRowWhileAReferenceRowStillExists() {
        seedReclaimedObject();

        assertEquals(1, objects.markDeleting(HASH), "归零后应能把对象标为 deleting");

        // 修复前:restrict 让这行抛 DataIntegrityViolationException(即接口 500)。
        assertEquals(1, objects.deleteByHashAndUri(HASH, URI), "对象行必须可删");

        assertNull(objects.findByHash(HASH), "对象行应已删除");
        assertEquals(0L, jdbc.queryForObject(
                "select count(*) from library_asset_file where id = ?", Long.class, FILE),
                "归属该对象的引用行应随对象行一并清理");
    }

    @Test
    void cascadeDoesNotTouchAFileRowOfAnotherObject() {
        seedReclaimedObject();
        String otherHash = "f".repeat(64);
        String otherFile = FILE + "_other";
        Timestamp now = Timestamp.from(Instant.now());
        jdbc.update("insert into library_object (content_hash, storage_uri, size_bytes, content_type, status, created_at) values (?,?,?,?,?,?)",
                otherHash, URI + ".other", 64L, "image/png", "ready", now);
        jdbc.update("insert into library_asset_file (id, asset_id, kind, storage_uri, checksum_sha256, object_hash, size_bytes, original_filename, created_at) values (?,?,?,?,?,?,?,?,?)",
                otherFile, ASSET, "original", URI + ".other", otherHash, otherHash, 64L, "other.png", now);
        try {
            objects.markDeleting(HASH);
            assertEquals(1, objects.deleteByHashAndUri(HASH, URI));

            assertNotNull(jdbc.queryForObject(
                    "select id from library_asset_file where id = ?", String.class, otherFile),
                    "cascade 只应清理该对象的引用行");
        } finally {
            jdbc.update("delete from library_asset_file where id = ?", otherFile);
            jdbc.update("delete from library_object where content_hash = ?", otherHash);
        }
    }
}
