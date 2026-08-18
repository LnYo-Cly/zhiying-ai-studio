package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerReference;
import org.springframework.http.HttpStatus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** autoValidate / AutoLink / marks → prompt 片段（composer-pills-references-v1 §3–4）。 */
final class ComposerReferenceSupport {
    private ComposerReferenceSupport() {}

    static boolean autoValidate(ComposerDraft draft) {
        Object raw = draft.parameters().get("autoValidateAssets");
        if (raw == null) return true;
        if (raw instanceof Boolean b) return b;
        return !"false".equalsIgnoreCase(String.valueOf(raw));
    }

    static boolean autoLink(ComposerDraft draft) {
        Object raw = draft.parameters().get("autoLinkReferences");
        if (raw == null) return true;
        if (raw instanceof Boolean b) return b;
        return !"false".equalsIgnoreCase(String.valueOf(raw));
    }

    /** 不合规时抛 validation_error，列出引用原因。 */
    static void validateReferences(ComposerDraft draft) {
        if (!autoValidate(draft)) return;
        List<String> errors = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (ComposerReference reference : draft.references()) {
            if (reference == null) {
                errors.add("存在空引用");
                continue;
            }
            String id = reference.referenceId() == null ? "" : reference.referenceId().trim();
            if (id.isEmpty()) errors.add("引用缺少 referenceId");
            else if (!seen.add(id)) errors.add("重复引用 " + id);
            if (reference.sourceNodeId() == null || reference.sourceNodeId().isBlank()) {
                errors.add((id.isEmpty() ? "某引用" : id) + " 缺少 sourceNodeId");
            }
            if (reference.sourceNodeKind() == null || !ComposerDraftMapper.MODALITIES.contains(reference.sourceNodeKind())) {
                errors.add((id.isEmpty() ? "某引用" : id) + " sourceNodeKind 无效");
            }
            if (reference.ordinal() < 1) errors.add((id.isEmpty() ? "某引用" : id) + " ordinal 必须 ≥ 1");
        }
        for (String markError : validateMarks(draft)) errors.add(markError);
        if (!errors.isEmpty()) {
            throw new ComposerProblem(HttpStatus.UNPROCESSABLE_ENTITY, "validation_error",
                    "素材校验失败：" + String.join("；", errors), false);
        }
    }

    @SuppressWarnings("unchecked")
    static List<String> validateMarks(ComposerDraft draft) {
        Object raw = draft.parameters().get("marks");
        if (!(raw instanceof List<?> list) || list.isEmpty()) return List.of();
        List<String> errors = new ArrayList<>();
        Set<String> refIds = new LinkedHashSet<>();
        for (ComposerReference reference : draft.references()) {
            if (reference != null && reference.referenceId() != null) refIds.add(reference.referenceId());
        }
        int index = 0;
        for (Object element : list) {
            index += 1;
            if (!(element instanceof Map<?, ?> map)) {
                errors.add("marks[" + index + "] 格式无效");
                continue;
            }
            String referenceId = string(map.get("referenceId"));
            if (referenceId.isBlank()) errors.add("marks[" + index + "] 缺少 referenceId");
            else if (!refIds.isEmpty() && !refIds.contains(referenceId)) {
                errors.add("marks[" + index + "] 引用不存在: " + referenceId);
            }
            for (String key : List.of("x", "y", "w", "h")) {
                double value = number(map.get(key), Double.NaN);
                if (Double.isNaN(value) || value < 0 || value > 1) {
                    errors.add("marks[" + index + "]." + key + " 须在 0..1");
                }
            }
        }
        return errors;
    }

    /**
     * 用 parameters.workspaceNodes=[{id,title,kind}] 扫 prompt，补全未显式引用的节点。
     * 返回新增引用列表（不含原有）。
     */
    @SuppressWarnings("unchecked")
    static List<ComposerReference> autoLinkReferences(ComposerDraft draft) {
        if (!autoLink(draft)) return List.of();
        String prompt = draft.prompt() == null ? "" : draft.prompt();
        if (prompt.isBlank()) return List.of();
        Object raw = draft.parameters().get("workspaceNodes");
        if (!(raw instanceof List<?> nodes) || nodes.isEmpty()) return List.of();

        Set<String> existingNodeIds = new LinkedHashSet<>();
        int maxOrdinal = 0;
        for (ComposerReference reference : draft.references()) {
            if (reference == null) continue;
            if (reference.sourceNodeId() != null) existingNodeIds.add(reference.sourceNodeId());
            maxOrdinal = Math.max(maxOrdinal, reference.ordinal());
        }

        List<ComposerReference> linked = new ArrayList<>();
        for (Object element : nodes) {
            if (!(element instanceof Map<?, ?> map)) continue;
            String id = string(map.get("id"));
            String title = string(map.get("title"));
            String kind = string(map.get("kind")).toLowerCase(Locale.ROOT);
            if (id.isBlank() || title.isBlank() || title.length() < 2) continue;
            if (existingNodeIds.contains(id)) continue;
            if (!prompt.contains(title)) continue;
            if (!ComposerDraftMapper.MODALITIES.contains(kind)) kind = "text";
            maxOrdinal += 1;
            linked.add(new ComposerReference(
                    "autolink:" + id,
                    id,
                    kind,
                    null,
                    "reference",
                    maxOrdinal,
                    string(map.get("assetId")).isBlank() ? null : string(map.get("assetId"))
            ));
            existingNodeIds.add(id);
        }
        return linked;
    }

    static ComposerDraft withLinkedReferences(ComposerDraft draft, List<ComposerReference> linked) {
        if (linked.isEmpty()) return draft;
        List<ComposerReference> merged = new ArrayList<>(draft.references());
        merged.addAll(linked);
        return new ComposerDraft(
                draft.schemaVersion(), draft.projectId(), draft.nodeId(), draft.nodeKind(), draft.modality(),
                draft.operation(), draft.prompt(), draft.richText(), List.copyOf(merged), draft.modelId(),
                draft.parameters(), draft.clientRequestId()
        );
    }

    /** marks + catalog 片段附加到 prompt（不改 references）。 */
    @SuppressWarnings("unchecked")
    static String enhancedPrompt(ComposerDraft draft) {
        StringBuilder builder = new StringBuilder(draft.prompt() == null ? "" : draft.prompt().trim());
        appendFragment(builder, draft.parameters().get("effectPrompt"));
        appendFragment(builder, draft.parameters().get("cameraPrompt"));
        appendFragment(builder, draft.parameters().get("stylePrompt"));
        Object raw = draft.parameters().get("marks");
        if (raw instanceof List<?> list) {
            for (Object element : list) {
                if (!(element instanceof Map<?, ?> map)) continue;
                double x = number(map.get("x"), 0);
                double y = number(map.get("y"), 0);
                double w = number(map.get("w"), 0);
                double h = number(map.get("h"), 0);
                if (w <= 0 || h <= 0) continue;
                appendFragment(builder, String.format(Locale.ROOT,
                        "仅修改区域(%.2f,%.2f,%.2f,%.2f)内内容", x, y, w, h));
            }
        }
        return builder.toString().trim();
    }

    static ComposerDraft withEnhancedPrompt(ComposerDraft draft) {
        String next = enhancedPrompt(draft);
        if (next.equals(draft.prompt() == null ? "" : draft.prompt().trim())) return draft;
        return new ComposerDraft(
                draft.schemaVersion(), draft.projectId(), draft.nodeId(), draft.nodeKind(), draft.modality(),
                draft.operation(), next.isBlank() ? null : next, draft.richText(), draft.references(),
                draft.modelId(), draft.parameters(), draft.clientRequestId()
        );
    }

    static List<Map<String, Object>> linkedAsMaps(List<ComposerReference> linked) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (ComposerReference reference : linked) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("referenceId", reference.referenceId());
            row.put("sourceNodeId", reference.sourceNodeId());
            row.put("sourceNodeKind", reference.sourceNodeKind());
            row.put("slot", reference.slot());
            row.put("ordinal", reference.ordinal());
            if (reference.assetId() != null) row.put("assetId", reference.assetId());
            rows.add(row);
        }
        return rows;
    }

    private static void appendFragment(StringBuilder builder, Object value) {
        if (value == null) return;
        String text = String.valueOf(value).trim();
        if (text.isEmpty() || "null".equals(text)) return;
        if (!builder.isEmpty()) builder.append('\n');
        builder.append(text);
    }

    private static String string(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private static double number(Object value, double fallback) {
        if (value instanceof Number n) return n.doubleValue();
        try {
            return value == null ? fallback : Double.parseDouble(String.valueOf(value));
        } catch (Exception ignored) {
            return fallback;
        }
    }
}
