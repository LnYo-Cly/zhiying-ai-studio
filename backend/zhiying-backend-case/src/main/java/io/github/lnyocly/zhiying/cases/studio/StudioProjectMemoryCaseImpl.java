package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.Item;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.ProjectMemoryListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.ProjectMemorySettingsResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.UpdateProjectMemorySettingsRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentProjectMemoryRepository;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ProjectMemorySettingsRepository;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentProjectMemoryEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 项目记忆的隐私与开关（Y3-PR3 / G6，设计 §4.5）。
 *
 * <p>权限沿用仓内项目协作口径（{@link ProjectAccessGuard}）：
 * 列表/检索 = viewer 起；单条软删 = editor 起；清空与开关 = owner。
 * 非成员一律 404「项目不存在或无权访问」，不泄露项目是否存在。
 *
 * <p>管理端没有读记忆正文的入口（§4.6）；本 case 只服务于项目成员自己的设置页。
 */
@Service
public class StudioProjectMemoryCaseImpl implements IStudioProjectMemoryCase {

    /** 与抽取配额同口径：配额内全部可见，列表不静默截断。 */
    private static final int LIST_LIMIT = 500;

    private static final Set<String> KINDS =
            Set.of("character", "scene", "style", "decision", "preference", "fact");

    private final AgentProjectMemoryRepository memories;
    private final ProjectMemorySettingsRepository settings;
    private final ProjectAccessGuard accessGuard;

    public StudioProjectMemoryCaseImpl(AgentProjectMemoryRepository memories,
                                       ProjectMemorySettingsRepository settings,
                                       ProjectAccessGuard accessGuard) {
        this.memories = memories;
        this.settings = settings;
        this.accessGuard = accessGuard;
    }

    @Override
    public ProjectMemoryListResponseDTO list(String projectId, String kind, String query) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        String normalizedKind = normalizeKind(kind);
        String normalizedQuery = query == null || query.isBlank() ? null : query.trim();
        List<AgentProjectMemoryEntity> rows = normalizedQuery == null
                ? memories.listRecent(projectId, normalizedKind, LIST_LIMIT)
                : memories.search(projectId, normalizedKind, normalizedQuery, LIST_LIMIT);
        return new ProjectMemoryListResponseDTO(ProjectMemoryListResponseDTO.SCHEMA, projectId,
                rows.stream().map(this::toItem).toList());
    }

    @Override
    @Transactional
    public void delete(String projectId, String memoryId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_EDITOR);
        if (memoryId == null || memoryId.isBlank()
                || memories.softDelete(projectId, memoryId, Instant.now()) == 0) {
            throw problem(HttpStatus.NOT_FOUND, "memory_not_found", "记忆不存在或已被删除");
        }
    }

    @Override
    @Transactional
    public int clear(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        return memories.softDeleteAll(projectId, Instant.now());
    }

    @Override
    public ProjectMemorySettingsResponseDTO settings(String projectId) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        return new ProjectMemorySettingsResponseDTO(projectId, settings.isEnabled(projectId));
    }

    @Override
    @Transactional
    public ProjectMemorySettingsResponseDTO updateSettings(String projectId,
                                                           UpdateProjectMemorySettingsRequestDTO request) {
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_OWNER);
        if (request == null || request.enabled() == null) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "enabled 必填");
        }
        settings.updateEnabled(projectId, request.enabled(), Instant.now());
        return new ProjectMemorySettingsResponseDTO(projectId, request.enabled());
    }

    private String normalizeKind(String kind) {
        if (kind == null || kind.isBlank()) {
            return null;
        }
        String normalized = kind.trim().toLowerCase(Locale.ROOT);
        if (!KINDS.contains(normalized)) {
            throw problem(HttpStatus.BAD_REQUEST, "invalid_request", "不支持的记忆类别：" + kind);
        }
        return normalized;
    }

    private Item toItem(AgentProjectMemoryEntity memory) {
        return new Item(memory.getId(), memory.getKind(), memory.getText(), memory.getConfidence(),
                memory.getSourceSessionId(), memory.getCreatedAt(), memory.getUpdatedAt(), memory.getScore());
    }

    private static ApiProblem problem(HttpStatus status, String code, String message) {
        return new ApiProblem(status, code, message, false);
    }
}
