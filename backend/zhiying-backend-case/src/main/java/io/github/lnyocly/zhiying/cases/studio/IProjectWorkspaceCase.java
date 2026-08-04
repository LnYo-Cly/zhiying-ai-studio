package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceSaveRequestDTO;

public interface IProjectWorkspaceCase {
    ProjectWorkspaceResponseDTO get(String projectId);

    ProjectWorkspaceResponseDTO save(String projectId, ProjectWorkspaceSaveRequestDTO request);
}
