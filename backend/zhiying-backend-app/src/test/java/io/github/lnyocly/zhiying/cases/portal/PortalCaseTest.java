package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.portal.dto.PortalOverviewResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.portal.adapter.repository.PortalRepository;
import io.github.lnyocly.zhiying.domain.portal.model.PortalContent;
import io.github.lnyocly.zhiying.domain.portal.model.PortalPublication;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.ArrayList;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PortalCaseTest {
    private final InMemoryProjects projects = new InMemoryProjects();
    private final InMemoryAssets assets = new InMemoryAssets();
    private final InMemoryPortal portal = new InMemoryPortal();
    private final PublicSkills skills = new PublicSkills();
    private final FakeCurrentUser currentUser = new FakeCurrentUser();
    private final FakeSigner signer = new FakeSigner();
    private PortalCaseImpl service;

    @BeforeEach
    void setUp() {
        currentUser.id = "usr_owner";
        currentUser.authenticated = true;
        service = new PortalCaseImpl(projects, currentUser, assets, skills, portal, signer);
    }

    @Test
    void summaryReturnsStableContractAndOwnedRecentProjects() {
        projects.insert(project("prj_owner", "usr_owner", "我的项目", "active"));
        projects.insert(project("prj_other", "usr_other", "别人的项目", "active"));

        PortalOverviewResponseDTO response = service.summary();

        assertEquals("1", response.schemaVersion());
        assertTrue(response.auth().authenticated());
        assertEquals(List.of("prj_owner"), response.recentProjects().stream()
                .map(PortalOverviewResponseDTO.RecentProjectResponseDTO::id).toList());
        assertTrue(response.banners().isEmpty());
        assertTrue(response.skills().isEmpty());
        assertTrue(response.categories().isEmpty());
        assertTrue(response.works().items().isEmpty());
        assertEquals(false, response.works().hasMore());
        assertTrue(response.composer().enabled());
    }

    @Test
    void summaryProjectsOnlyPublicSkillFields() {
        skills.values.add(new SkillCatalogPort.PublicSkill(
                "skill_storyboard_planner",
                "分镜规划",
                "把一句灵感拆成可执行的镜头路径",
                "/brand/skills/storyboard.svg",
                "编排",
                0,
                true
        ));

        PortalOverviewResponseDTO.SkillResponseDTO skill = service.summary().skills().get(0);

        assertEquals("skill_storyboard_planner", skill.id());
        assertEquals("分镜规划", skill.name());
        assertEquals("把一句灵感拆成可执行的镜头路径", skill.description());
        assertEquals("/brand/skills/storyboard.svg", skill.iconAssetId());
        assertEquals("编排", skill.category());
        assertEquals(0, skill.priceCredits());
        assertTrue(skill.available());
    }

    @Test
    void unauthenticatedSummaryDoesNotReadPrivateProjects() {
        currentUser.authenticated = false;
        projects.insert(project("prj_owner", "usr_owner", "私有项目", "active"));

        PortalOverviewResponseDTO response = service.summary();

        assertEquals(false, response.auth().authenticated());
        assertEquals(true, response.auth().loginRequired());
        assertTrue(response.recentProjects().isEmpty());
    }

    @Test
    void summaryProjectsOptionalBannerVideoPreview() {
        portal.content = new PortalContent(null, null, List.of(
                new PortalContent.Banner("banner-1", "片段重拍", "poster-1", "video-1",
                        new PortalContent.Action("route", "/canvas"), 1, true)
        ), List.of());

        PortalOverviewResponseDTO.BannerResponseDTO banner = service.summary().banners().get(0);

        assertEquals("poster-1", banner.imageAssetId());
        assertEquals("video-1", banner.videoAssetId());
    }

    @Test
    void publishPersistsReviewingPublicationAndReplaysIdempotently() {
        projects.insert(project("prj_owner", "usr_owner", "我的项目", "active"));
        assets.values.add(asset("video-1", "video"));
        assets.values.add(asset("cover-1", "reference_image"));
        var request = new io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO(
                "1", "prj_owner", "short-film", "作品一", "描述", "video-1", "cover-1", "public", 0, "request-1");

        var first = service.publish(request);
        var replay = service.publish(request);

        assertEquals("reviewing", first.status());
        assertEquals(first.publicationId(), replay.publicationId());
        assertEquals(1, portal.values.size());
    }

    @Test
    void publishRejectsNullOrBlankRequiredFieldsWithoutNpe() {
        projects.insert(project("prj_owner", "usr_owner", "我的项目", "active"));
        assets.values.add(asset("video-1", "video"));
        assets.values.add(asset("cover-1", "reference_image"));

        var nullWorkType = new io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO(
                "1", "prj_owner", null, "作品一", "描述", "video-1", "cover-1", "public", 0, "req-1");
        var nullVisibility = new io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO(
                "1", "prj_owner", "short-film", "作品一", "描述", "video-1", "cover-1", null, 0, "req-2");
        var blankTitle = new io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO(
                "1", "prj_owner", "short-film", "   ", "描述", "video-1", "cover-1", "public", 0, "req-3");
        var blankRequestId = new io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO(
                "1", "prj_owner", "short-film", "作品一", "描述", "video-1", "cover-1", "public", 0, " ");

        assertEquals("INVALID_WORK_TYPE",
                assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                        () -> service.publish(nullWorkType)).code());
        assertEquals("INVALID_PROCESS_VISIBILITY",
                assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                        () -> service.publish(nullVisibility)).code());
        assertEquals("INVALID_REQUEST",
                assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                        () -> service.publish(blankTitle)).code());
        assertEquals("INVALID_REQUEST",
                assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class,
                        () -> service.publish(blankRequestId)).code());
    }

    @Test
    void portalActionsFailClosedBeforeTheyReachTheBrowser() {
        portal.content = new PortalContent(
                new PortalContent.Announcement("ann-1", "公告", "内容",
                        new PortalContent.Action("external", "javascript:alert(1)"), null, true),
                null, List.of(), List.of());

        assertEquals(null, service.summary().announcement().action());
    }

    @Test
    void recentProjectsCarryCoverUrlFromOneBatchQuery() {
        projects.insert(project("prj_a", "usr_owner", "项目甲", "active"));
        projects.insert(project("prj_b", "usr_owner", "项目乙", "active"));
        projects.insert(project("prj_c", "usr_owner", "项目丙", "active"));
        assets.covers.put("prj_a", new AssetRepository.AssetCover(
                "prj_a", "ast_cover_a", "asf_preview_a", "usr_owner"));
        assets.covers.put("prj_b", new AssetRepository.AssetCover(
                "prj_b", "ast_video_b", "asf_preview_b", "usr_owner"));

        var rows = service.recentProjects(8);

        assertEquals(1, assets.coverBatchCalls, "封面必须一次批量取，不得每个工程一条 SQL");
        assertEquals(3, assets.lastCoverProjectIds.size());
        var byId = new HashMap<String, PortalOverviewResponseDTO.RecentProjectResponseDTO>();
        for (var row : rows) byId.put(row.id(), row);
        assertTrue(byId.get("prj_a").coverUrl().contains("/assets/ast_cover_a/files/asf_preview_a/content"));
        assertTrue(byId.get("prj_a").coverUrl().contains("signature="));
        assertTrue(byId.get("prj_b").coverUrl().contains("/assets/ast_video_b/files/asf_preview_b/content"));
        assertEquals(null, byId.get("prj_c").coverUrl());
    }

    @Test
    void recentProjectsHaveNullCoverUrlWhenAssetRepositoryIsUnavailable() {
        projects.insert(project("prj_a", "usr_owner", "项目甲", "active"));
        PortalCaseImpl bare = new PortalCaseImpl(projects, currentUser);

        var rows = bare.recentProjects(8);

        assertEquals(1, rows.size());
        assertEquals(null, rows.get(0).coverUrl());
    }

    @Test
    void worksReadsPublishedRowsFromThePortalRepository() {
        Instant now = Instant.now();
        portal.values.add(new PortalPublication(
                "pub-1", "usr_owner", "prj_owner", null, "short-film", "公开作品", "描述",
                "video-1", "cover-1", "public", 0, "request-1", "fingerprint", "published", "work-1",
                null, null, "创作者", null, 3, 2, 1, now, now, now));

        var response = service.works(null, null, null, 12);

        assertEquals(List.of("公开作品"), response.items().stream()
                .map(PortalOverviewResponseDTO.WorkCardResponseDTO::title).toList());
    }

    private ProjectEntity project(String id, String owner, String title, String status) {
        Instant now = Instant.now();
        return new ProjectEntity(id, owner, title, null, status, null, now, now);
    }

    private AssetEntity asset(String id, String type) {
        Instant now = Instant.now();
        return new AssetEntity(id, "prj_owner", "usr_owner", type, id, "active", "[]", "{}", null, null, null, now, now);
    }

    private static class FakeSigner implements io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner {
        @Override
        public String sign(String projectId, String assetId, String fileId, String ownerUserId, long expiresEpochSecond) {
            return "sig_" + projectId + "_" + assetId + "_" + fileId;
        }

        @Override
        public boolean verify(String projectId, String assetId, String fileId, String ownerUserId,
                              long expiresEpochSecond, String signature) {
            return sign(projectId, assetId, fileId, ownerUserId, expiresEpochSecond).equals(signature);
        }
    }

    private static class FakeCurrentUser implements CurrentUserPort {
        private String id;
        private boolean authenticated;

        @Override
        public String userId() {
            return id;
        }

        @Override
        public boolean authenticated() {
            return authenticated;
        }
    }

    private static class InMemoryProjects implements ProjectRepository {
        private final Map<String, ProjectEntity> values = new HashMap<>();

        @Override
        public List<ProjectEntity> listByOwner(String ownerUserId) {
            return values.values().stream()
                    .filter(project -> ownerUserId.equals(project.getOwnerUserId()))
                    .filter(project -> project.getDeletedAt() == null)
                    .sorted(Comparator.comparing(ProjectEntity::getUpdatedAt).reversed())
                    .toList();
        }

        @Override
        public ProjectEntity findOwned(String id, String ownerUserId) {
            return values.values().stream()
                    .filter(project -> id.equals(project.getId()))
                    .filter(project -> ownerUserId.equals(project.getOwnerUserId()))
                    .findFirst().orElse(null);
        }
        public String findRole(String projectId, String userId) {
            return findOwned(projectId, userId) != null ? ROLE_OWNER : null;
        }

        @Override
        public int insert(ProjectEntity project) {
            values.put(project.getId(), project);
            return 1;
        }

        @Override
        public int updateOwned(ProjectEntity project) {
            return 0;
        }

        @Override
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) {
            return 0;
        }
    }

    private static class InMemoryAssets implements AssetRepository {
        private final List<AssetEntity> values = new ArrayList<>();
        private final Map<String, AssetCover> covers = new HashMap<>();
        private int coverBatchCalls = 0;
        private List<String> lastCoverProjectIds = List.of();

        @Override
        public List<AssetEntity> listByProject(String projectId, String ownerUserId) {
            return values.stream().filter(asset -> projectId.equals(asset.getProjectId()) && ownerUserId.equals(asset.getOwnerUserId())).toList();
        }

        @Override
        public List<AssetCover> listLatestImageCovers(List<String> projectIds, String ownerUserId) {
            coverBatchCalls += 1;
            lastCoverProjectIds = List.copyOf(projectIds);
            return projectIds.stream().map(covers::get).filter(java.util.Objects::nonNull).toList();
        }

        @Override
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) {
            return values.stream().filter(asset -> assetId.equals(asset.getId()) && projectId.equals(asset.getProjectId()) && ownerUserId.equals(asset.getOwnerUserId())).findFirst().orElse(null);
        }

        public int insert(AssetEntity asset) { values.add(asset); return 1; }
        public int updateOwned(AssetEntity asset) { return 1; }
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
    }

    private static class InMemoryPortal implements PortalRepository {
        private final List<PortalPublication> values = new ArrayList<>();
        private PortalContent content = new PortalContent(null, null, List.of(), List.of());

        public PortalContent loadContent(Instant now) { return content; }

        public List<PortalPublication> listPublished(String categoryId, String query, Instant beforePublishedAt, String beforeId, int limit) {
            return values.stream().filter(value -> "published".equals(value.status())).limit(limit).toList();
        }

        public PortalPublication findByOwnerAndRequestId(String ownerUserId, String clientRequestId) {
            return values.stream().filter(value -> ownerUserId.equals(value.ownerUserId()) && clientRequestId.equals(value.clientRequestId())).findFirst().orElse(null);
        }

        public int insertPublication(PortalPublication publication) {
            if (findByOwnerAndRequestId(publication.ownerUserId(), publication.clientRequestId()) != null) return 0;
            values.add(publication);
            return 1;
        }

        @Override
        public List<PortalPublication> listForAdmin(String status, int limit) {
            return values.stream()
                    .filter(value -> status == null || status.isBlank() || status.equals(value.status()))
                    .limit(limit)
                    .toList();
        }

        @Override
        public PortalPublication findPublicationById(String id) {
            return values.stream().filter(value -> id.equals(value.id())).findFirst().orElse(null);
        }

        @Override
        public int updatePublicationReview(String id, String expectedStatus, String nextStatus, String workId,
                                           String rejectionCode, String rejectionMessage,
                                           Instant publishedAt, Instant updatedAt) {
            for (int i = 0; i < values.size(); i++) {
                PortalPublication current = values.get(i);
                if (!id.equals(current.id()) || !expectedStatus.equals(current.status())) continue;
                values.set(i, new PortalPublication(
                        current.id(), current.ownerUserId(), current.projectId(), current.categoryId(),
                        current.workType(), current.title(), current.description(), current.videoAssetId(),
                        current.coverAssetId(), current.processVisibility(), current.tipMinimumCredits(),
                        current.clientRequestId(), current.requestFingerprint(), nextStatus, workId,
                        rejectionCode, rejectionMessage, current.authorDisplayName(), current.authorAvatarAssetId(),
                        current.views(), current.likes(), current.processCount(), publishedAt,
                        current.createdAt(), updatedAt));
                return 1;
            }
            return 0;
        }
    }

    private static class PublicSkills implements SkillCatalogPort {
        private final List<PublicSkill> values = new java.util.ArrayList<>();

        @Override
        public List<PublicSkill> listPublicSkills() {
            return List.copyOf(values);
        }

        @Override
        public List<RuntimeSkill> listRuntimeSkills() {
            return List.of();
        }

        @Override
        public List<SkillDefinition> listDefinitions() {
            return List.of();
        }

        @Override
        public java.util.Optional<RuntimeSkill> findRuntimeSkill(String runtimeName) {
            return java.util.Optional.empty();
        }

        @Override
        public List<String> listSkillFiles(String skillId) {
            return List.of();
        }

        @Override
        public java.util.Optional<String> readSkillFile(String skillId, String path) {
            return java.util.Optional.empty();
        }

        @Override
        public void save(SkillDefinition skill) {
        }

        @Override
        public boolean delete(String publicId) {
            return false;
        }
    }
}
