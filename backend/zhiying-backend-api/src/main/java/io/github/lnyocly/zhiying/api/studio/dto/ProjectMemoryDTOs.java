package io.github.lnyocly.zhiying.api.studio.dto;

import java.time.Instant;
import java.util.List;

/**
 * Y3-PR3 / G6：项目级 Agent 记忆的请求/响应 DTO（对应 {@code /api/v1/projects/{id}/agent-memories}）。
 *
 * <p>列表与检索都以 {@code projectId} 为路径参数——租户边界只从 URL + 当前用户成员身份来，
 * 请求体里没有 projectId 字段（与 {@code memory_search} 的规则一致）。
 */
public final class ProjectMemoryDTOs {

    private ProjectMemoryDTOs() {
    }

    public record ProjectMemoryListResponseDTO(
            String schemaVersion,
            String projectId,
            List<Item> items
    ) {
        public static final String SCHEMA = "project-memory-list.v1";
    }

    /** {@code score} 只在检索（q 非空）时有值：{@code similarity(text, query)}。 */
    public record Item(
            String id,
            String kind,
            String text,
            double confidence,
            String sourceSessionId,
            Instant createdAt,
            Instant updatedAt,
            Double score
    ) {
    }

    public record ProjectMemorySettingsResponseDTO(
            String projectId,
            boolean enabled
    ) {
        public static final String SCHEMA = "project-memory-settings.v1";
    }

    public record UpdateProjectMemorySettingsRequestDTO(
            Boolean enabled
    ) {
    }
}
