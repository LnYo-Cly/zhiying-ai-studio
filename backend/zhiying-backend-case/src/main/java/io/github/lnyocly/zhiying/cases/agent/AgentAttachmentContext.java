package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.cases.composer.VisionMediaDataUri;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 附件入模（契约 §2.4 attachments：node/asset）：
 * <ul>
 *   <li>节点/资产 id、世界书设定 → user 附加文本段（原有行为）；</li>
 *   <li>图片资产 + 当前模型支持视觉 → 通过 {@link VisionMediaDataUri} 内联成 data URI，
 *       作为多模态 user 消息真实入模；不支持视觉或非图片资产退回原有文本描述。</li>
 * </ul>
 */
final class AgentAttachmentContext {

    private static final Logger log = LoggerFactory.getLogger(AgentAttachmentContext.class);

    private final StorageService storage;
    private final AssetRepository assets;
    private final ModelCatalogRepository modelCatalog;

    AgentAttachmentContext(StorageService storage, AssetRepository assets, ModelCatalogRepository modelCatalog) {
        this.storage = storage;
        this.assets = assets;
        this.modelCatalog = modelCatalog;
    }

    /** 本回合要交给模型的 user 文本与附图（附图已按视觉能力过滤）。 */
    record Prepared(String promptText, List<String> imageDataUris) {
    }

    Prepared prepare(SendMessageRequestDTO request, String userId, String modelId) {
        return new Prepared(promptText(request), imageDataUris(request, userId, modelId));
    }

    /**
     * 附件与世界书设定转成 agent 可读的 user 附加段：
     * 节点从 workspaceSnapshot 取标题；资产仅带 id（资产名不在快照内）；
     * 世界书条目全量拼入（@标题 只是注意力引导，无需特判）。
     */
    static String promptText(SendMessageRequestDTO request) {
        StringBuilder sb = new StringBuilder();
        if (request.attachments() != null && !request.attachments().isEmpty()) {
            Map<String, String> nodeTitles = new HashMap<>();
            Object nodes = request.workspaceSnapshot() == null ? null : request.workspaceSnapshot().get("nodes");
            if (nodes instanceof List<?> list) {
                for (Object item : list) {
                    if (item instanceof Map<?, ?> node && node.get("id") != null && node.get("title") != null) {
                        nodeTitles.put(String.valueOf(node.get("id")), String.valueOf(node.get("title")));
                    }
                }
            }
            for (SendMessageRequestDTO.Attachment attachment : request.attachments()) {
                if (attachment == null) continue;
                if (sb.isEmpty()) sb.append("\n\n[用户引用]\n");
                if ("node".equals(attachment.kind()) && attachment.nodeId() != null) {
                    sb.append("- 画布节点「").append(nodeTitles.getOrDefault(attachment.nodeId(), attachment.nodeId()))
                            .append("」(id=").append(attachment.nodeId()).append(")\n");
                } else if ("asset".equals(attachment.kind()) && attachment.assetId() != null) {
                    sb.append("- 资产 id=").append(attachment.assetId()).append("\n");
                }
            }
        }
        appendWorldbookContext(request, sb);
        String base = request.text() == null ? "" : request.text();
        return sb.isEmpty() ? base : base + sb;
    }

    /** 世界书设定段：快照 worldbookEntries 整段拼入；条目数超快照上限时注明截断。 */
    private static void appendWorldbookContext(SendMessageRequestDTO request, StringBuilder sb) {
        if (request.workspaceSnapshot() == null
                || !(request.workspaceSnapshot().get("worldbookEntries") instanceof List<?> entries)
                || entries.isEmpty()) {
            return;
        }
        if (sb.isEmpty()) sb.append("\n\n");
        sb.append("[世界书设定] 用户可能用 @标题 指代这些设定：\n");
        for (Object item : entries) {
            if (item instanceof Map<?, ?> entry && entry.get("title") != null) {
                sb.append("- ").append(entry.get("title"))
                        .append("（").append(text(entry.get("kind"))).append("）：")
                        .append(text(entry.get("summary"))).append(" ").append(text(entry.get("details")))
                        .append("\n");
            }
        }
        int total = request.workspaceSnapshot().get("worldbookEntryCount") instanceof Number count
                ? count.intValue() : entries.size();
        if (total > entries.size()) {
            sb.append("（世界书共 ").append(total).append(" 条，快照仅含前 ").append(entries.size()).append(" 条）\n");
        }
    }

    private static String text(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    /** 附图列表：模型不支持视觉、缺资产访问面或附件不是图片时为空（退回纯文本描述）。 */
    private List<String> imageDataUris(SendMessageRequestDTO request, String userId, String modelId) {
        if (request.attachments() == null || request.attachments().isEmpty()
                || storage == null || assets == null || !supportsVision(modelId)) {
            return List.of();
        }
        List<String> uris = new ArrayList<>();
        for (SendMessageRequestDTO.Attachment attachment : request.attachments()) {
            if (attachment == null || !"asset".equals(attachment.kind()) || attachment.assetId() == null) continue;
            String dataUri = imageDataUri(attachment.assetId(), userId);
            if (dataUri != null) uris.add(dataUri);
        }
        return uris;
    }

    /** 单张图片资产 → data URI；非图片/读不到返回 null（该附件仍留在文本描述里）。 */
    private String imageDataUri(String assetId, String userId) {
        AssetEntity asset = assets.findReadable(assetId, userId);
        if (asset == null || asset.getStorageUri() == null) return null;
        try {
            StorageService.StoredContent content = storage.read(asset.getStorageUri());
            if (!isImage(asset, content)) return null;
            return VisionMediaDataUri.dataUri(content, "image/png");
        } catch (Exception exception) {
            log.warn("agent attachment image unreadable assetId={}: {}", assetId, exception.toString());
            return null;
        }
    }

    private static boolean isImage(AssetEntity asset, StorageService.StoredContent content) {
        String mime = content.contentType();
        if (mime != null && !mime.isBlank()) return mime.startsWith("image/");
        return asset.getType() != null && asset.getType().contains("image");
    }

    /** 目录里的能力字段是视觉判定的唯一来源（ai_model_catalog.supports_vision）。 */
    private boolean supportsVision(String modelId) {
        if (modelCatalog == null || modelId == null || modelId.isBlank()) return false;
        Map<String, Object> model = modelCatalog.findById(modelId);
        Object value = model == null ? null : model.get("supportsVision");
        return value instanceof Boolean vision ? vision : Boolean.parseBoolean(String.valueOf(value));
    }
}
