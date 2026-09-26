package io.github.lnyocly.zhiying.trigger.mcp;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationCandidateResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetFileResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetListResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectListResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectResponseDTO;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectWorkspaceResponseDTO;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * MCP 响应字段白名单：把 case 层 DTO 投影为对外字段集合——
 * 不整表外抛（schemaVersion/内部 provider 标识/校验和等实现细节不透出）。
 */
final class McpToolViews {

    private McpToolViews() {
    }

    static Map<String, Object> projectListView(ProjectListResponseDTO dto) {
        List<Map<String, Object>> items = dto.projects() == null
                ? List.of()
                : dto.projects().stream().map(McpToolViews::projectView).toList();
        return Map.of("projects", items);
    }

    static Map<String, Object> projectView(ProjectResponseDTO dto) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("projectId", dto.projectId());
        view.put("title", dto.title());
        view.put("description", dto.description());
        view.put("status", dto.status());
        view.put("createdAt", dto.createdAt());
        view.put("updatedAt", dto.updatedAt());
        return view;
    }

    static Map<String, Object> workspaceView(ProjectWorkspaceResponseDTO dto) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("projectId", dto.projectId());
        view.put("revision", dto.revision());
        view.put("workflow", dto.workflow());
        view.put("worldbook", dto.worldbook());
        view.put("updatedAt", dto.updatedAt());
        return view;
    }

    static Map<String, Object> assetListView(AssetListResponseDTO dto) {
        List<Map<String, Object>> items = dto.assets() == null
                ? List.of()
                : dto.assets().stream().map(McpToolViews::assetView).toList();
        return Map.of("assets", items);
    }

    static Map<String, Object> assetView(AssetResponseDTO dto) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("assetId", dto.assetId());
        view.put("projectId", dto.projectId());
        view.put("type", dto.type());
        view.put("name", dto.name());
        view.put("status", dto.status());
        view.put("tags", dto.tags());
        view.put("storageUri", dto.storageUri());
        view.put("previewUri", dto.previewUri());
        view.put("deliveryUrl", dto.deliveryUrl());
        view.put("metadata", dto.metadata());
        view.put("files", dto.files() == null
                ? List.of()
                : dto.files().stream().map(McpToolViews::fileView).toList());
        view.put("createdAt", dto.createdAt());
        view.put("updatedAt", dto.updatedAt());
        return view;
    }

    static Map<String, Object> fileView(AssetFileResponseDTO dto) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("fileId", dto.fileId());
        view.put("kind", dto.kind());
        view.put("storageUri", dto.storageUri());
        view.put("deliveryUrl", dto.deliveryUrl());
        view.put("sizeBytes", dto.sizeBytes());
        view.put("originalFilename", dto.originalFilename());
        view.put("contentType", dto.contentType());
        view.put("createdAt", dto.createdAt());
        return view;
    }

    static Map<String, Object> generationTaskView(GenerationTaskResponseDTO dto) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("taskId", dto.taskId());
        view.put("projectId", dto.projectId());
        view.put("shotId", dto.shotId());
        view.put("model", dto.model());
        view.put("status", dto.status());
        view.put("candidateCount", dto.candidateCount());
        view.put("candidates", dto.candidates() == null
                ? List.of()
                : dto.candidates().stream().map(McpToolViews::candidateView).toList());
        if (dto.error() != null) {
            Map<String, Object> error = new LinkedHashMap<>();
            error.put("code", dto.error().code());
            error.put("message", dto.error().message());
            error.put("retryable", dto.error().retryable());
            view.put("error", error);
        } else {
            view.put("error", null);
        }
        view.put("createdAt", dto.createdAt());
        view.put("updatedAt", dto.updatedAt());
        view.put("completedAt", dto.completedAt());
        return view;
    }

    static Map<String, Object> candidateView(GenerationCandidateResponseDTO dto) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("candidateId", dto.candidateId());
        view.put("status", dto.status());
        view.put("videoUri", dto.videoUri());
        view.put("thumbnailUri", dto.thumbnailUri());
        view.put("tailFrameUri", dto.tailFrameUri());
        view.put("durationMs", dto.durationMs());
        view.put("model", dto.model());
        return view;
    }
}
