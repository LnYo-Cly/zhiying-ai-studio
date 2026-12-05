package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerNodeHistoryResponseDTO;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * K4 节点级媒体版本历史。数据源是既有 {@code composer_submission}（project_id + shot_node_id + result_json），
 * 不新建表：result_json 里的 assetIds 经资产签名投递换出浏览器地址（同 AssetCaseImpl.deliveryUrl 形状），
 * 存储内部 URI 不出后端。
 */
@Service
public class ComposerNodeHistoryCaseImpl implements IComposerNodeHistoryCase {
    /** 回看面板只取最近 N 条，不做无限翻页。 */
    static final int LIMIT = 30;
    private static final String SCHEMA_VERSION = "composer-node-history.v1";
    private static final long DELIVERY_TTL_SECONDS = 300;
    private static final int PROMPT_SUMMARY_LIMIT = 60;

    private final ProjectAccessGuard accessGuard;
    private final ComposerSubmissionRepository submissions;
    private final AssetRepository assets;
    private final AssetFileRepository files;
    private final AssetDeliverySigner deliverySigner;
    private final ObjectMapper objectMapper;

    public ComposerNodeHistoryCaseImpl(
            ProjectAccessGuard accessGuard,
            ComposerSubmissionRepository submissions,
            AssetRepository assets,
            AssetFileRepository files,
            AssetDeliverySigner deliverySigner,
            ObjectMapper objectMapper
    ) {
        this.accessGuard = accessGuard;
        this.submissions = submissions;
        this.assets = assets;
        this.files = files;
        this.deliverySigner = deliverySigner;
        this.objectMapper = objectMapper;
    }

    @Override
    public ComposerNodeHistoryResponseDTO list(String projectId, String nodeId) {
        // 项目成员（owner/editor/viewer）可看同项目节点历史；非成员按仓内约定 404「不存在或无权访问」。
        accessGuard.requireAccess(projectId, ProjectRepository.ROLE_VIEWER);
        if (nodeId == null || nodeId.isBlank()) {
            return new ComposerNodeHistoryResponseDTO(SCHEMA_VERSION, List.of());
        }
        List<HistoryRow> rows = new ArrayList<>();
        Set<String> allAssetIds = new LinkedHashSet<>();
        for (ComposerSubmission submission : submissions.listSucceededByShot(projectId, nodeId, LIMIT)) {
            if (!"succeeded".equals(submission.status())) {
                continue;
            }
            List<String> assetIds = resultAssetIds(submission.resultJson());
            // 没有结果资产的提交没有可预览/可写回的内容，不进历史。
            if (assetIds.isEmpty()) {
                continue;
            }
            rows.add(new HistoryRow(submission, assetIds));
            allAssetIds.addAll(assetIds);
        }
        if (rows.isEmpty()) {
            return new ComposerNodeHistoryResponseDTO(SCHEMA_VERSION, List.of());
        }
        Map<String, AssetEntity> assetsById = assets.findByProjectAndIds(projectId, allAssetIds);
        Map<String, List<AssetFileEntity>> filesByAsset = assetsById.isEmpty()
                ? Map.of()
                : files.listByAssets(assetsById.keySet());
        long expires = Instant.now().plusSeconds(DELIVERY_TTL_SECONDS).getEpochSecond();
        List<ComposerNodeHistoryResponseDTO.Item> items = new ArrayList<>(rows.size());
        for (HistoryRow row : rows) {
            ComposerSubmission submission = row.submission();
            JsonNode draft = readJson(submission.draftJson());
            items.add(new ComposerNodeHistoryResponseDTO.Item(
                    submission.submissionId(),
                    submission.createdAt(),
                    submission.modality(),
                    text(draft, "modelId"),
                    promptSummary(text(draft, "prompt")),
                    row.assetIds(),
                    deliveryUrls(row.assetIds(), assetsById, filesByAsset, expires)));
        }
        return new ComposerNodeHistoryResponseDTO(SCHEMA_VERSION, newestFirst(items));
    }

    private record HistoryRow(ComposerSubmission submission, List<String> assetIds) {
    }

    /** 时间倒序是接口契约：SQL 已按 created_at desc 取最近 N 条，这里对 ≤N 条结果再定序，口径只此一处。 */
    private static List<ComposerNodeHistoryResponseDTO.Item> newestFirst(
            List<ComposerNodeHistoryResponseDTO.Item> items) {
        items.sort(Comparator
                .comparing(ComposerNodeHistoryResponseDTO.Item::createdAt,
                        Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(ComposerNodeHistoryResponseDTO.Item::submissionId, Comparator.reverseOrder()));
        return items;
    }

    private List<String> resultAssetIds(String resultJson) {
        JsonNode result = readJson(resultJson);
        JsonNode ids = result == null ? null : result.path("assetIds");
        if (ids == null || !ids.isArray()) {
            return List.of();
        }
        List<String> assetIds = new ArrayList<>();
        for (JsonNode id : ids) {
            if (id.isTextual() && !id.asText().isBlank()) {
                assetIds.add(id.asText());
            }
        }
        return assetIds;
    }

    /** 与 AssetCaseImpl.deliveryUrl 同形：签名绑定 owner + 文件 + 过期，浏览器经 /api/backend 代理取。 */
    private List<String> deliveryUrls(
            List<String> assetIds,
            Map<String, AssetEntity> assetsById,
            Map<String, List<AssetFileEntity>> filesByAsset,
            long expires) {
        List<String> urls = new ArrayList<>(assetIds.size());
        for (String assetId : assetIds) {
            AssetEntity asset = assetsById.get(assetId);
            if (asset == null) {
                continue;
            }
            AssetFileEntity file = preferredFile(filesByAsset.getOrDefault(assetId, List.of()));
            if (file == null) {
                continue;
            }
            String signature = deliverySigner.sign(
                    asset.getProjectId(), asset.getId(), file.getId(), asset.getOwnerUserId(), expires);
            urls.add("/api/v1/projects/" + asset.getProjectId()
                    + "/assets/" + asset.getId()
                    + "/files/" + file.getId()
                    + "/content?expires=" + expires
                    + "&signature=" + signature);
        }
        return urls;
    }

    private static AssetFileEntity preferredFile(List<AssetFileEntity> assetFiles) {
        return assetFiles.stream()
                .filter(file -> "preview".equals(file.getKind()))
                .findFirst()
                .orElseGet(() -> assetFiles.stream().findFirst().orElse(null));
    }

    private JsonNode readJson(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readTree(json);
        } catch (Exception exception) {
            return null;
        }
    }

    private static String text(JsonNode node, String field) {
        if (node == null) {
            return null;
        }
        JsonNode value = node.path(field);
        return value.isTextual() && !value.asText().isBlank() ? value.asText().trim() : null;
    }

    private static String promptSummary(String prompt) {
        if (prompt == null) {
            return "";
        }
        return prompt.length() > PROMPT_SUMMARY_LIMIT
                ? prompt.substring(0, PROMPT_SUMMARY_LIMIT) + "…"
                : prompt;
    }
}
