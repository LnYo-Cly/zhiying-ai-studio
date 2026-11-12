package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerNodeHistoryResponseDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** K4：节点级媒体版本历史（项目成员可见、仅成功项、时间倒序、签名投递地址）。 */
class ComposerNodeHistoryCaseTest {
    private final ObjectMapper json = new ObjectMapper();
    private ComposerSubmissionRepository submissions;
    private ProjectRepository projects;
    private AssetRepository assets;
    private AssetFileRepository files;
    private ComposerNodeHistoryCaseImpl service;

    @BeforeEach
    void setUp() {
        submissions = mock(ComposerSubmissionRepository.class);
        projects = mock(ProjectRepository.class);
        assets = mock(AssetRepository.class);
        files = mock(AssetFileRepository.class);
        AssetDeliverySigner signer = new FakeSigner();
        service = new ComposerNodeHistoryCaseImpl(
                new ProjectAccessGuard(projects, () -> "viewer-1"), submissions, assets, files, signer, json);
    }

    @Test
    void memberSeesTeammateSucceededSubmissionsNewestFirst() {
        when(projects.findRole("p1", "viewer-1")).thenReturn(ProjectRepository.ROLE_VIEWER);
        when(submissions.listSucceededByShot("p1", "node-1", 30)).thenReturn(List.of(
                succeeded("sub_old", "owner-1", "2026-10-17T06:00:00Z", "ast_old", "旧提示词", "model-a"),
                succeeded("sub_new", "teammate-2", "2026-10-17T09:00:00Z", "ast_new", "新提示词", "model-b")));
        when(assets.findByProject("p1", "ast_old")).thenReturn(asset("ast_old"));
        when(assets.findByProject("p1", "ast_new")).thenReturn(asset("ast_new"));
        when(files.listByAsset("ast_old")).thenReturn(List.of(file("file_old", "ast_old")));
        when(files.listByAsset("ast_new")).thenReturn(List.of(file("file_new", "ast_new")));

        ComposerNodeHistoryResponseDTO page = service.list("p1", "node-1");

        assertEquals(2, page.items().size());
        assertEquals("sub_new", page.items().get(0).submissionId(), "按创建时间倒序");
        assertEquals("sub_old", page.items().get(1).submissionId());
        assertEquals("model-b", page.items().get(0).model());
        assertEquals("新提示词", page.items().get(0).promptSummary());
        assertEquals(List.of("ast_new"), page.items().get(0).assetIds());
        verify(submissions).listSucceededByShot("p1", "node-1", 30);
    }

    @Test
    void nonMemberIsRejectedBeforeAnyRead() {
        when(projects.findRole("p1", "viewer-1")).thenReturn(null);

        ApiProblem problem = assertThrows(ApiProblem.class, () -> service.list("p1", "node-1"));

        // 仓内统一约定（ProjectAccessGuard）：不可见项目按「不存在或无权访问」404，不泄露项目是否存在。
        assertEquals(HttpStatus.NOT_FOUND, problem.status());
        assertEquals("project_not_found", problem.code());
        verify(submissions, org.mockito.Mockito.never()).listSucceededByShot(anyString(), anyString(), anyInt());
    }

    @Test
    void failedRowsNeverLeakIntoHistory() {
        when(projects.findRole("p1", "viewer-1")).thenReturn(ProjectRepository.ROLE_OWNER);
        when(submissions.listSucceededByShot("p1", "node-1", 30)).thenReturn(List.of(
                succeeded("sub_ok", "owner-1", "2026-10-17T09:00:00Z", "ast_ok", "成功", "model-a"),
                failed("sub_failed", "owner-1")));
        when(assets.findByProject("p1", "ast_ok")).thenReturn(asset("ast_ok"));
        when(files.listByAsset("ast_ok")).thenReturn(List.of(file("file_ok", "ast_ok")));

        ComposerNodeHistoryResponseDTO page = service.list("p1", "node-1");

        assertEquals(1, page.items().size());
        assertEquals("sub_ok", page.items().get(0).submissionId());
    }

    @Test
    void urlsAreSignedDeliveryUrlsNotStorageUris() {
        when(projects.findRole("p1", "viewer-1")).thenReturn(ProjectRepository.ROLE_OWNER);
        when(submissions.listSucceededByShot("p1", "node-1", 30)).thenReturn(List.of(
                succeeded("sub_1", "owner-1", "2026-10-17T09:00:00Z", "ast_1", "雨夜", "model-a")));
        when(assets.findByProject("p1", "ast_1")).thenReturn(asset("ast_1"));
        when(files.listByAsset("ast_1")).thenReturn(List.of(file("file_1", "ast_1")));

        String url = service.list("p1", "node-1").items().get(0).urls().get(0);

        assertTrue(url.startsWith("/api/v1/projects/p1/assets/ast_1/files/file_1/content?expires="), url);
        assertTrue(url.contains("&signature=sig_p1_ast_1_file_1"), url);
        assertFalse(url.contains("storage://"), "不得下发存储内部 URI");
    }

    @Test
    void emptyHistoryReturnsEmptyItems() {
        when(projects.findRole("p1", "viewer-1")).thenReturn(ProjectRepository.ROLE_EDITOR);
        when(submissions.listSucceededByShot("p1", "node-1", 30)).thenReturn(List.of());

        assertTrue(service.list("p1", "node-1").items().isEmpty());
    }

    private static ComposerSubmission succeeded(String id, String userId, String createdAt,
                                                String assetId, String prompt, String model) {
        String draft = "{\"projectId\":\"p1\",\"nodeId\":\"node-1\",\"prompt\":\"" + prompt
                + "\",\"modelId\":\"" + model + "\"}";
        String result = "{\"assetIds\":[\"" + assetId + "\"]}";
        Instant time = Instant.parse(createdAt);
        return new ComposerSubmission(id, userId, "req_" + id, "quote_1", "fp", draft,
                "succeeded", "image", null, 1, 100, 1, result, null, null, time, time);
    }

    private static ComposerSubmission failed(String id, String userId) {
        Instant time = Instant.parse("2026-10-17T10:00:00Z");
        return new ComposerSubmission(id, userId, "req_" + id, "quote_1", "fp",
                "{\"projectId\":\"p1\",\"nodeId\":\"node-1\"}", "failed", "image", null,
                1, 0, 1, "{}", "provider_error", "boom", time, time);
    }

    private static AssetEntity asset(String id) {
        Instant now = Instant.parse("2026-10-17T09:00:00Z");
        return new AssetEntity(id, "p1", "owner-1", "image", id, "active", "[]", "{}",
                null, null, null, now, now);
    }

    private static AssetFileEntity file(String id, String assetId) {
        AssetFileEntity value = new AssetFileEntity(id, assetId, "original",
                "storage://bucket/" + id, "hash_" + id, 1024, id + ".png", "image/png",
                Instant.parse("2026-10-17T09:00:00Z"));
        value.setObjectHash("hash_" + id);
        return value;
    }

    private static class FakeSigner implements AssetDeliverySigner {
        @Override
        public String sign(String projectId, String assetId, String fileId, String ownerUserId, long expires) {
            return "sig_" + projectId + "_" + assetId + "_" + fileId;
        }

        @Override
        public boolean verify(String projectId, String assetId, String fileId, String ownerUserId,
                              long expires, String signature) {
            return sign(projectId, assetId, fileId, ownerUserId, expires).equals(signature);
        }
    }
}
