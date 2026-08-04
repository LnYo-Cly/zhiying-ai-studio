package io.github.lnyocly.zhiying.cases.studio;

import io.github.lnyocly.zhiying.api.studio.dto.CreateProjectRequestDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.UpdateProjectRequestDTO;

public interface IProjectCase {
    ProjectListResponseDTO list();

    ProjectResponseDTO create(CreateProjectRequestDTO request);

    ProjectResponseDTO get(String projectId);

    ProjectResponseDTO update(String projectId, UpdateProjectRequestDTO request);

    void delete(String projectId);
}
