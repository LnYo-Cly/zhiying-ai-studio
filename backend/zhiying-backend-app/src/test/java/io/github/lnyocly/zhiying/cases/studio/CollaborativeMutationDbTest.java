package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectMemberRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectWorkspaceRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectMemberEntity;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectWorkspaceEntity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * 协作写入与并发 SQL 契约实库测试：
 * 1. library_asset 软删按 v_project_access（owner/editor）授权，支持 owner 删 editor 资产与 editor 删 owner 资产，同时拦截 viewer；
 * 2. studio_project_member 与 studio_project_workspace 的 on conflict do nothing 在事务内不中止 PostgreSQL 事务。
 */
@SpringBootTest(properties = {
        "zhiying.generation.worker.enabled=false",
        "spring.datasource.hikari.initialization-fail-timeout=-1",
        "zhiying.provider.master-key=test-only-master-key"
})
class CollaborativeMutationDbTest {

    private static final String SUFFIX = UUID.randomUUID().toString().replace("-", "").substring(0, 10);
    private static final String OWNER = "usr_own_" + SUFFIX;
    private static final String EDITOR = "usr_edt_" + SUFFIX;
    private static final String VIEWER = "usr_vwr_" + SUFFIX;
    private static final String PROJECT = "prj_col_" + SUFFIX;
    private static final String ASSET_BY_EDITOR = "ast_edt_" + SUFFIX;
    private static final String ASSET_BY_OWNER = "ast_own_" + SUFFIX;

    @Autowired
    UserRepository users;

    @Autowired
    ProjectRepository projects;

    @Autowired
    ProjectMemberRepository members;

    @Autowired
    ProjectWorkspaceRepository workspaces;

    @Autowired
    AssetRepository assets;

    @Autowired
    AssetFileRepository assetFiles;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    PlatformTransactionManager txManager;

    @AfterEach
    void cleanup() {
        jdbc.update("delete from library_asset_file where asset_id in (?, ?)", ASSET_BY_EDITOR, ASSET_BY_OWNER);
        jdbc.update("delete from library_asset where project_id = ?", PROJECT);
        jdbc.update("delete from studio_project_workspace where project_id = ?", PROJECT);
        jdbc.update("delete from studio_project_member where project_id = ?", PROJECT);
        jdbc.update("delete from studio_project where id = ?", PROJECT);
        jdbc.update("delete from identity_user where id in (?, ?, ?)", OWNER, EDITOR, VIEWER);
    }

    private void seedProjectAndCollaborators() {
        Instant now = Instant.now();
        for (String id : new String[]{OWNER, EDITOR, VIEWER}) {
            users.insert(new UserEntity(id, id + "@test.io", id + "@test.io", id, "active", now, now));
        }
        projects.insert(new ProjectEntity(PROJECT, OWNER, "collab", null, "active", null, now, now));
        assertEquals(1, members.insert(new ProjectMemberEntity(PROJECT, EDITOR, ProjectRepository.ROLE_EDITOR, null), OWNER));
        assertEquals(1, members.insert(new ProjectMemberEntity(PROJECT, VIEWER, ProjectRepository.ROLE_VIEWER, null), OWNER));
    }

    @Test
    void collaborativeAssetSoftDeleteAllowsOwnerAndEditorButBlocksViewer() {
        seedProjectAndCollaborators();
        Instant now = Instant.now();
        assets.insert(new AssetEntity(ASSET_BY_EDITOR, PROJECT, EDITOR, "reference_image", "editor.png",
                "active", "[]", "{}", null, null, null, now, now));
        assets.insert(new AssetEntity(ASSET_BY_OWNER, PROJECT, OWNER, "reference_image", "owner.png",
                "active", "[]", "{}", null, null, null, now, now));

        // viewer 无权删除任何资产
        assertEquals(0, assets.softDeleteOwned(PROJECT, ASSET_BY_OWNER, VIEWER, Instant.now(), Instant.now()));
        assertEquals(0, assets.softDeleteOwned(PROJECT, ASSET_BY_EDITOR, VIEWER, Instant.now(), Instant.now()));

        // owner 可删除协作 editor 上传的资产；editor 可删除 owner 上传的资产
        assertEquals(1, assets.softDeleteOwned(PROJECT, ASSET_BY_EDITOR, OWNER, Instant.now(), Instant.now()));
        assertEquals(1, assets.softDeleteOwned(PROJECT, ASSET_BY_OWNER, EDITOR, Instant.now(), Instant.now()));
    }

    @Test
    void conflictOnMemberAndWorkspaceInsertsKeepsPostgresTransactionHealthy() {
        seedProjectAndCollaborators();
        TransactionTemplate tx = new TransactionTemplate(txManager);

        tx.executeWithoutResult(status -> {
            // 重复插入成员：on conflict do nothing 返回 0 且不破坏当前事务
            assertEquals(0, members.insert(
                    new ProjectMemberEntity(PROJECT, EDITOR, ProjectRepository.ROLE_VIEWER, null), OWNER));
            assertEquals(ProjectRepository.ROLE_EDITOR, members.find(PROJECT, EDITOR).getRole());

            // 重复初始化工作区：on conflict do nothing 返回 0，同一事务内后续 SELECT 正常读取已提交行
            Instant now = Instant.now();
            String doc = "{\"schemaVersion\":\"workspace-document.v1\",\"workflow\":{\"schemaVersion\":1,\"projectId\":\""
                    + PROJECT + "\"},\"worldbook\":{\"schemaVersion\":1,\"projectId\":\"" + PROJECT + "\"}}";
            ProjectWorkspaceEntity first = new ProjectWorkspaceEntity(PROJECT, doc, 1, now);
            first.setUpdatedBy(OWNER);
            assertEquals(1, workspaces.insert(first));
            assertEquals(0, workspaces.insert(first));
            assertNotNull(workspaces.find(PROJECT));
        });
    }

    @Test
    void canReadStorageUriEnforcesProjectAccessAcrossAssetAndFiles() {
        seedProjectAndCollaborators();
        Instant now = Instant.now();
        String mainUri = "rustfs://col/" + SUFFIX + "/main.mp4";
        String previewUri = "rustfs://col/" + SUFFIX + "/preview.jpg";
        String fileUri = "rustfs://col/" + SUFFIX + "/extra.png";
        assets.insert(new AssetEntity(ASSET_BY_OWNER, PROJECT, OWNER, "video", "clip.mp4",
                "active", "[]", "{}", mainUri, previewUri, null, now, now));
        assetFiles.insert(new AssetFileEntity("asf_" + SUFFIX, ASSET_BY_OWNER, "other", fileUri,
                "0".repeat(64), 12L, "extra.png", "image/png", now));

        String outsider = "usr_out_" + SUFFIX;
        for (String uri : new String[]{mainUri, previewUri, fileUri}) {
            assertEquals(true, assets.canReadStorageUri(OWNER, uri));
            assertEquals(true, assets.canReadStorageUri(EDITOR, uri));
            assertEquals(true, assets.canReadStorageUri(VIEWER, uri));
            assertEquals(false, assets.canReadStorageUri(outsider, uri));
        }

        // 软删后即使原成员也不得再读取该 storageUri
        assertEquals(1, assets.softDeleteOwned(PROJECT, ASSET_BY_OWNER, OWNER, Instant.now(), Instant.now()));
        assertEquals(false, assets.canReadStorageUri(OWNER, mainUri));
        assertEquals(false, assets.canReadStorageUri(OWNER, fileUri));
    }
}
