package io.github.lnyocly.zhiying.api.studio.dto;

/** 协作 P0：工作区版本号探测（不携带文档载荷，供前端「他人正在编辑」轮询）。 */
public record WorkspaceRevisionResponseDTO(
        String projectId,
        long revision,
        String updatedBy,
        String updatedByName
) {
}
