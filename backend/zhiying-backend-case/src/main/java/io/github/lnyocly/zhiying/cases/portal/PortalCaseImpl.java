package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.library.dto.AssetDeliveryResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.CursorPageResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PortalOverviewResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PublishWorkResponseDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner;
import io.github.lnyocly.zhiying.domain.portal.adapter.repository.PortalRepository;
import io.github.lnyocly.zhiying.domain.portal.model.PortalContent;
import io.github.lnyocly.zhiying.domain.portal.model.PortalPublication;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class PortalCaseImpl implements IPortalCase {
    private static final String SCHEMA_VERSION = "1";
    private static final int RECENT_PROJECT_LIMIT = 8;
    private static final int WORK_LIMIT = 12;
    private static final int MAX_LIMIT = 50;
    /** 与 AssetCaseImpl.deliver 同一投递 TTL；门户只负责拼出既有签名地址，不新造签名算法。 */
    private static final long DELIVERY_TTL_SECONDS = 300;
    private static final Pattern PUBLIC_ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._:-]{0,127}");
    private static final List<String> ROUTES = List.of("/", "/canvas", "/login");

    private final ProjectRepository projects;
    private final CurrentUserPort currentUser;
    private final AssetRepository assets;
    private final AssetFileRepository files;
    private final StorageService storage;
    private final SkillCatalogPort skillCatalog;
    private final PortalRepository portalRepository;
    private final AssetDeliverySigner deliverySigner;

    @Autowired
    public PortalCaseImpl(ProjectRepository projects, CurrentUserPort currentUser, AssetRepository assets,
                          SkillCatalogPort skillCatalog, PortalRepository portalRepository,
                          AssetFileRepository files, StorageService storage, AssetDeliverySigner deliverySigner) {
        this.projects = projects;
        this.currentUser = currentUser;
        this.assets = assets;
        this.files = files;
        this.storage = storage;
        this.skillCatalog = skillCatalog;
        this.portalRepository = portalRepository;
        this.deliverySigner = deliverySigner;
    }

    public PortalCaseImpl(ProjectRepository projects, CurrentUserPort currentUser,
                          AssetRepository assets, SkillCatalogPort skillCatalog) {
        this(projects, currentUser, assets, skillCatalog, null, null, null, null);
    }

    public PortalCaseImpl(ProjectRepository projects, CurrentUserPort currentUser,
                          AssetRepository assets, SkillCatalogPort skillCatalog,
                          PortalRepository portalRepository) {
        this(projects, currentUser, assets, skillCatalog, portalRepository, null, null, null);
    }

    /** case 单测入口：显式注入投递签名器以验证封面 URL，其余存储依赖保持可选。 */
    public PortalCaseImpl(ProjectRepository projects, CurrentUserPort currentUser,
                          AssetRepository assets, SkillCatalogPort skillCatalog,
                          PortalRepository portalRepository, AssetDeliverySigner deliverySigner) {
        this(projects, currentUser, assets, skillCatalog, portalRepository, null, null, deliverySigner);
    }

    public PortalCaseImpl(ProjectRepository projects, CurrentUserPort currentUser) {
        this(projects, currentUser, null, null, null, null, null, null);
    }

    @Override
    public PortalOverviewResponseDTO summary() {
        boolean authenticated = currentUser.authenticated();
        PortalContent content = portalRepository == null
                ? new PortalContent(null, null, List.of(), List.of())
                : portalRepository.loadContent(Instant.now());
        return new PortalOverviewResponseDTO(
                SCHEMA_VERSION,
                new PortalOverviewResponseDTO.AuthResponseDTO(authenticated, !authenticated),
                announcement(content.announcement()),
                campaign(content.campaign()),
                content.banners().stream().map(this::banner).toList(),
                publicSkills(),
                content.categories().stream().map(this::category).toList(),
                recentProjects(RECENT_PROJECT_LIMIT),
                works(null, null, null, WORK_LIMIT),
                new PortalOverviewResponseDTO.ComposerResponseDTO(
                        true,
                        "说说你的创意，知影会在画布上帮你展开 …",
                        20_000
                )
        );
    }

    @Override
    public CursorPageResponseDTO<PortalOverviewResponseDTO.WorkCardResponseDTO> works(
            String categoryId, String query, String cursor, int limit) {
        if (portalRepository == null) return new CursorPageResponseDTO<>(List.of(), null, false);
        int pageSize = normalizeLimit(limit);
        CursorKey before = decodeCursor(cursor);
        List<PortalPublication> rows = portalRepository.listPublished(
                blankToNull(categoryId), blankToNull(query), before.publishedAt(), before.id(), pageSize + 1);
        boolean hasMore = rows.size() > pageSize;
        List<PortalPublication> page = rows.stream().limit(pageSize).toList();
        String nextCursor = hasMore && !page.isEmpty()
                ? encodeCursor(page.get(page.size() - 1))
                : null;
        return new CursorPageResponseDTO<>(page.stream().map(this::work).toList(), nextCursor, hasMore);
    }

    @Override
    public CursorPageResponseDTO<PortalOverviewResponseDTO.SkillResponseDTO> skills(
            String query, String cursor, int limit) {
        String normalizedQuery = query == null ? "" : query.trim().toLowerCase();
        List<PortalOverviewResponseDTO.SkillResponseDTO> items = publicSkills().stream()
                .filter(skill -> normalizedQuery.isBlank()
                        || skill.name().toLowerCase().contains(normalizedQuery)
                        || (skill.description() != null && skill.description().toLowerCase().contains(normalizedQuery)))
                .limit(normalizeLimit(limit))
                .toList();
        return new CursorPageResponseDTO<>(items, null, false);
    }

    @Override
    public List<PortalOverviewResponseDTO.RecentProjectResponseDTO> recentProjects(int limit) {
        if (!currentUser.authenticated()) return List.of();
        List<ProjectEntity> page = projects.listByOwner(currentUser.userId()).stream()
                .limit(normalizeLimit(limit))
                .toList();
        // 一次批量取全部工程封面，不在流式 map 里逐工程查库。
        Map<String, String> covers = coverUrls(page.stream().map(ProjectEntity::getId).toList());
        return page.stream()
                .map(project -> recentProject(project, covers.get(project.getId())))
                .toList();
    }

    private Map<String, String> coverUrls(List<String> projectIds) {
        if (assets == null || deliverySigner == null || projectIds.isEmpty()) return Map.of();
        Map<String, String> urls = new java.util.HashMap<>();
        for (AssetRepository.AssetCover cover : assets.listLatestImageCovers(projectIds, currentUser.userId())) {
            if (cover == null || cover.assetId() == null || cover.fileId() == null) continue;
            long expires = Instant.now().plusSeconds(DELIVERY_TTL_SECONDS).getEpochSecond();
            String signature = deliverySigner.sign(cover.projectId(), cover.assetId(), cover.fileId(),
                    cover.ownerUserId(), expires);
            urls.put(cover.projectId(), "/api/v1/projects/" + cover.projectId()
                    + "/assets/" + cover.assetId()
                    + "/files/" + cover.fileId()
                    + "/content?expires=" + expires + "&signature=" + signature);
        }
        return urls;
    }

    @Override
    public PublishWorkResponseDTO publish(PublishWorkRequestDTO request) {
        requireAuthenticated();
        if (portalRepository == null) throw problem(HttpStatus.NOT_IMPLEMENTED, "PUBLISH_NOT_CONFIGURED", "公开作品发布存储尚未配置");
        if (request == null || !"1".equals(request.schemaVersion())) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_SCHEMA_VERSION", "不支持的首页发布协议版本");
        }
        validateRequest(request);
        ProjectEntity project = projects.findOwned(request.projectId(), currentUser.userId());
        if (project == null) throw problem(HttpStatus.NOT_FOUND, "PROJECT_NOT_FOUND", "项目不存在或无权访问");
        // 协作 P0：viewer 可见但不可发布（editor+）
        if (ProjectRepository.ROLE_VIEWER.equals(projects.findRole(request.projectId(), currentUser.userId()))) {
            throw problem(HttpStatus.FORBIDDEN, "PROJECT_FORBIDDEN", "当前角色为只读，无权发布作品");
        }
        if (assets == null
                || assets.findOwned(project.getId(), request.videoAssetId(), currentUser.userId()) == null
                || assets.findOwned(project.getId(), request.coverAssetId(), currentUser.userId()) == null) {
            throw problem(HttpStatus.NOT_FOUND, "ASSET_UNAVAILABLE", "发布媒体不存在或无权访问");
        }
        String fingerprint = fingerprint(request);
        PortalPublication existing = portalRepository.findByOwnerAndRequestId(currentUser.userId(), request.clientRequestId());
        if (existing != null) {
            if (!fingerprint.equals(existing.requestFingerprint())) {
                throw problem(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT", "clientRequestId 已用于另一份作品");
            }
            return response(existing);
        }
        Instant now = Instant.now();
        PortalPublication publication = new PortalPublication(
                "pub_" + UUID.randomUUID().toString().replace("-", ""), currentUser.userId(), request.projectId(),
                null, request.workType(), request.title(), request.description(), request.videoAssetId(),
                request.coverAssetId(), request.processVisibility(), request.tipMinimumCredits() == null ? 0 : request.tipMinimumCredits(),
                request.clientRequestId(), fingerprint, "reviewing", null, null, null, currentUser.userId(), null,
                0, 0, 0, null, now, now);
        if (portalRepository.insertPublication(publication) == 1) return response(publication);
        PortalPublication raced = portalRepository.findByOwnerAndRequestId(currentUser.userId(), request.clientRequestId());
        if (raced == null || !fingerprint.equals(raced.requestFingerprint())) {
            throw problem(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT", "作品发布幂等状态冲突，请重试");
        }
        return response(raced);
    }

    @Override
    public AssetDeliveryResponseDTO publicAsset(String assetId) {
        if (portalRepository == null || files == null || storage == null || !portalRepository.isPublicAsset(assetId)) {
            throw problem(HttpStatus.NOT_FOUND, "ASSET_UNAVAILABLE", "公开资产不存在或暂不可用");
        }
        var candidates = files.listByAsset(assetId);
        var file = candidates.stream()
                .filter(candidate -> "preview".equals(candidate.getKind()))
                .findFirst()
                .orElseGet(() -> candidates.stream().findFirst().orElse(null));
        if (file == null) throw problem(HttpStatus.NOT_FOUND, "ASSET_UNAVAILABLE", "公开资产文件不存在");
        var content = storage.read(file.getStorageUri());
        return new AssetDeliveryResponseDTO(content.content(),
                content.contentType() == null ? file.getContentType() : content.contentType(),
                file.getOriginalFilename());
    }

    private void validateRequest(PublishWorkRequestDTO request) {
        if (blankToNull(request.projectId()) == null
                || blankToNull(request.title()) == null
                || blankToNull(request.videoAssetId()) == null
                || blankToNull(request.coverAssetId()) == null
                || blankToNull(request.clientRequestId()) == null) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST",
                    "projectId、title、videoAssetId、coverAssetId 与 clientRequestId 必填");
        }
        if (request.workType() == null
                || !List.of("canvas", "short-film", "animation", "advertising", "other").contains(request.workType())) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_WORK_TYPE", "不支持的作品类型");
        }
        if (request.processVisibility() == null
                || !List.of("private", "public", "tips").contains(request.processVisibility())) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_PROCESS_VISIBILITY", "不支持的创作过程可见性");
        }
        if (request.tipMinimumCredits() != null && request.tipMinimumCredits() < 0) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_TIP_AMOUNT", "支持积分不能为负数");
        }
    }

    private void requireAuthenticated() {
        if (!currentUser.authenticated()) throw problem(HttpStatus.UNAUTHORIZED, "AUTH_REQUIRED", "请先登录后再发布作品");
    }

    private int normalizeLimit(int limit) {
        return Math.max(1, Math.min(MAX_LIMIT, limit <= 0 ? WORK_LIMIT : limit));
    }

    private PortalOverviewResponseDTO.AnnouncementResponseDTO announcement(PortalContent.Announcement value) {
        if (value == null) return null;
        return new PortalOverviewResponseDTO.AnnouncementResponseDTO(value.id(), value.label(), value.body(), action(value.action()), value.expiresAt(), value.dismissible());
    }

    private PortalOverviewResponseDTO.EntryCampaignResponseDTO campaign(PortalContent.Campaign value) {
        if (value == null) return null;
        return new PortalOverviewResponseDTO.EntryCampaignResponseDTO(value.id(), value.title(), value.description(),
                value.slides().stream().map(slide -> new PortalOverviewResponseDTO.EntryCampaignSlideResponseDTO(
                        slide.id(), slide.title(), slide.description(), slide.imageAssetId(), slide.videoAssetId(), action(slide.action()), slide.sortOrder())).toList(),
                value.dismissible(), value.expiresAt());
    }

    private PortalOverviewResponseDTO.BannerResponseDTO banner(PortalContent.Banner value) {
        return new PortalOverviewResponseDTO.BannerResponseDTO(value.id(), value.title(), value.imageAssetId(), value.videoAssetId(), action(value.action()), value.sortOrder(), value.enabled());
    }

    private PortalOverviewResponseDTO.CategoryResponseDTO category(PortalContent.Category value) {
        return new PortalOverviewResponseDTO.CategoryResponseDTO(value.id(), value.label(), value.sortOrder());
    }

    private PortalOverviewResponseDTO.WorkCardResponseDTO work(PortalPublication value) {
        String author = value.authorDisplayName() == null || value.authorDisplayName().isBlank()
                ? value.ownerUserId() : value.authorDisplayName();
        return new PortalOverviewResponseDTO.WorkCardResponseDTO(value.id(), value.projectId(), value.title(), value.coverAssetId(),
                value.workType(), author, value.authorAvatarAssetId(),
                new PortalOverviewResponseDTO.MetricsResponseDTO(value.views(), value.likes(), value.processCount()),
                value.processAvailable(), value.publishedAt());
    }

    private PortalOverviewResponseDTO.RecentProjectResponseDTO recentProject(ProjectEntity project, String coverUrl) {
        return new PortalOverviewResponseDTO.RecentProjectResponseDTO(
                project.getId(), project.getTitle(), null, null, project.getUpdatedAt(),
                "archived".equals(project.getStatus()) ? "archived" : "active", coverUrl);
    }

    private List<PortalOverviewResponseDTO.SkillResponseDTO> publicSkills() {
        if (skillCatalog == null) return List.of();
        return skillCatalog.listPublicSkills().stream()
                .map(skill -> new PortalOverviewResponseDTO.SkillResponseDTO(skill.publicId(), skill.displayName(), skill.iconAssetId(),
                        skill.description(), skill.category(), skill.priceCredits(), skill.available()))
                .toList();
    }

    private PortalOverviewResponseDTO.ActionResponseDTO action(PortalContent.Action value) {
        if (value == null || value.type() == null || value.ref() == null) return null;
        if ("route".equals(value.type()) && ROUTES.contains(value.ref())) return new PortalOverviewResponseDTO.ActionResponseDTO(value.type(), value.ref());
        if (("skill".equals(value.type()) || "project".equals(value.type())) && PUBLIC_ID.matcher(value.ref()).matches()) {
            return new PortalOverviewResponseDTO.ActionResponseDTO(value.type(), value.ref());
        }
        return null;
    }

    private String encodeCursor(PortalPublication value) {
        String raw = value.publishedAt() + "\n" + value.id();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    private CursorKey decodeCursor(String cursor) {
        if (cursor == null || cursor.isBlank()) return new CursorKey(null, null);
        try {
            String[] parts = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\n", 2);
            if (parts.length != 2 || parts[1].isBlank()) throw new IllegalArgumentException();
            return new CursorKey(Instant.parse(parts[0]), parts[1]);
        } catch (RuntimeException exception) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_CURSOR", "首页分页游标无效");
        }
    }

    private PublishWorkResponseDTO response(PortalPublication publication) {
        return new PublishWorkResponseDTO(publication.id(), publication.status(), publication.workId(), null);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String fingerprint(PublishWorkRequestDTO request) {
        String raw = String.join("\u001f", "1", request.projectId(), request.workType(), request.title(),
                request.description() == null ? "" : request.description(), request.videoAssetId(), request.coverAssetId(),
                request.processVisibility(), String.valueOf(request.tipMinimumCredits() == null ? 0 : request.tipMinimumCredits()));
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    private static ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }

    private record CursorKey(Instant publishedAt, String id) {
    }
}
