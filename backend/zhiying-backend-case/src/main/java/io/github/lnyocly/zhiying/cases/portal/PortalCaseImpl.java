package io.github.lnyocly.zhiying.cases.portal;

import io.github.lnyocly.zhiying.api.portal.dto.CursorPageResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PublishWorkRequestDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PublishWorkResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PortalOverviewResponseDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class PortalCaseImpl implements IPortalCase {
    private static final String SCHEMA_VERSION = "1";
    private static final int RECENT_PROJECT_LIMIT = 8;
    private static final int WORK_LIMIT = 12;
    private static final int MAX_LIMIT = 50;

    private final ProjectRepository projects;
    private final CurrentUserPort currentUser;
    private final AssetRepository assets;
    private final SkillCatalogPort skillCatalog;

    @Autowired
    public PortalCaseImpl(
            ProjectRepository projects,
            CurrentUserPort currentUser,
            AssetRepository assets,
            SkillCatalogPort skillCatalog
    ) {
        this.projects = projects;
        this.currentUser = currentUser;
        this.assets = assets;
        this.skillCatalog = skillCatalog;
    }

    public PortalCaseImpl(ProjectRepository projects, CurrentUserPort currentUser) {
        this(projects, currentUser, null, null);
    }

    @Override
    public PortalOverviewResponseDTO summary() {
        boolean authenticated = currentUser.authenticated();
        return new PortalOverviewResponseDTO(
                SCHEMA_VERSION,
                new PortalOverviewResponseDTO.AuthResponseDTO(authenticated, !authenticated),
                null,
                null,
                List.of(),
                publicSkills(),
                List.of(),
                recentProjects(RECENT_PROJECT_LIMIT),
                new CursorPageResponseDTO<>(List.of(), null, false),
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
        // The current schema has no public publication aggregate yet; return a real empty page.
        return new CursorPageResponseDTO<>(List.of(), null, false);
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
        if (!currentUser.authenticated()) {
            return List.of();
        }
        return projects.listByOwner(currentUser.userId()).stream()
                .limit(normalizeLimit(limit))
                .map(this::recentProject)
                .toList();
    }

    @Override
    public PublishWorkResponseDTO publish(PublishWorkRequestDTO request) {
        requireAuthenticated();
        if (!"1".equals(request.schemaVersion())) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_SCHEMA_VERSION", "不支持的首页发布协议版本");
        }
        ProjectEntity project = projects.findOwned(request.projectId(), currentUser.userId());
        if (project == null) {
            throw problem(HttpStatus.NOT_FOUND, "PROJECT_NOT_FOUND", "项目不存在或无权访问");
        }
        if (assets == null
                || assets.findOwned(project.getId(), request.videoAssetId(), currentUser.userId()) == null
                || assets.findOwned(project.getId(), request.coverAssetId(), currentUser.userId()) == null) {
            throw problem(HttpStatus.NOT_FOUND, "ASSET_UNAVAILABLE", "发布媒体不存在或无权访问");
        }
        if (!List.of("canvas", "short-film", "animation", "advertising", "other").contains(request.workType())) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_WORK_TYPE", "不支持的作品类型");
        }
        if (!List.of("private", "public", "tips").contains(request.processVisibility())) {
            throw problem(HttpStatus.BAD_REQUEST, "INVALID_PROCESS_VISIBILITY", "不支持的创作过程可见性");
        }
        throw problem(HttpStatus.NOT_IMPLEMENTED, "PUBLISH_NOT_CONFIGURED", "公开作品发布存储尚未配置");
    }

    private void requireAuthenticated() {
        if (!currentUser.authenticated()) {
            throw problem(HttpStatus.UNAUTHORIZED, "AUTH_REQUIRED", "请先登录后再发布作品");
        }
    }

    private int normalizeLimit(int limit) {
        return Math.max(1, Math.min(MAX_LIMIT, limit <= 0 ? WORK_LIMIT : limit));
    }

    private ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }

    private PortalOverviewResponseDTO.RecentProjectResponseDTO recentProject(ProjectEntity project) {
        return new PortalOverviewResponseDTO.RecentProjectResponseDTO(
                project.getId(), project.getTitle(), null, null, project.getUpdatedAt(),
                "archived".equals(project.getStatus()) ? "archived" : "active"
        );
    }

    private List<PortalOverviewResponseDTO.SkillResponseDTO> publicSkills() {
        if (skillCatalog == null) return List.of();
        return skillCatalog.listPublicSkills().stream()
                .map(skill -> new PortalOverviewResponseDTO.SkillResponseDTO(
                        skill.publicId(),
                        skill.displayName(),
                        skill.iconAssetId(),
                        skill.description(),
                        skill.category(),
                        skill.priceCredits(),
                        skill.available()
                ))
                .toList();
    }
}
