package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceSaveRequestDTO;

public interface IProjectWorkspaceCase {
    ProjectWorkspaceResponseDTO get(String projectId);

    ProjectWorkspaceResponseDTO save(String projectId, ProjectWorkspaceSaveRequestDTO request);

    /** 协作 P0：轻量版本号探测（不拉文档），供前端「他人正在编辑」提示轮询。 */
    io.github.lnyocly.zhiying.api.studio.dto.WorkspaceRevisionResponseDTO revision(String projectId);
}
