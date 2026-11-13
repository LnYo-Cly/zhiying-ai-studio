package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.ProjectMemoryListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.ProjectMemorySettingsResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemoryDTOs.UpdateProjectMemorySettingsRequestDTO;

/**
 * 项目级 Agent 记忆的隐私面（Y3-PR3 / G6，设计 §4.5）：
 * 成员可见/可搜、editor 可单条软删、owner 可清空并读写开关。
 */
public interface IStudioProjectMemoryCase {

    /** 列项目记忆；{@code kind} 可选，{@code query} 非空时走 pg_trgm 相似度检索。 */
    ProjectMemoryListResponseDTO list(String projectId, String kind, String query);

    /** 单条软删：删完立即从检索与列表消失。 */
    void delete(String projectId, String memoryId);

    /** 清空本项目全部记忆（owner 专属）。@return 影响行数 */
    int clear(String projectId);

    ProjectMemorySettingsResponseDTO settings(String projectId);

    ProjectMemorySettingsResponseDTO updateSettings(String projectId, UpdateProjectMemorySettingsRequestDTO request);
}
