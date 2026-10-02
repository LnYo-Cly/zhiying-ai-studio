package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * workspace_propose_ops 的 op 词表与 shape 级校验（fail fast，不静默降级）。
 *
 * <p>后端不执行画布/时间线语义：ops 原样随 APPROVAL wait 的 arguments 透传给宿主前端，
 * 前端再把 timeline.* op 映射为 WorkspaceOp 落到 smart-clip 节点的 TimelineProject
 * （tracks[]→clips[]）。这里只保证「模型提出的每个 op 满足契约 shape」，非法 op
 * 直接回执错误，不进入审批挂起。
 *
 * <p>非 timeline.* kind 保持宽松透传（前端对历史 kind 变体有归一容忍，后端不收紧
 * 旧词表）；timeline.* 是新契约词表，按字段白名单严格校验——未知字段拒收。
 */
public final class StudioWorkspaceOps {

    /** 时间线编辑 kind 词表（与前端 timeline-ops 契约字符串精确一致）。 */
    public static final Set<String> TIMELINE_OP_KINDS = Set.of(
            "timeline.split",
            "timeline.trim",
            "timeline.removeClips",
            "timeline.moveClip",
            "timeline.duplicateClips",
            "timeline.updateClip",
            "timeline.addCaption",
            "timeline.setTrackFlag");

    private StudioWorkspaceOps() {
    }

    /**
     * Validate the proposed ops array. Returns the first violation as a
     * human-readable message, or null when every op is acceptable.
     */
    /** 单批次 op 上限：超限往往是失控产物，也会把审批卡撑成不可读清单。 */
    public static final int MAX_OPS_PER_BATCH = 20;

    public static String validate(List<?> ops) {
        if (ops.size() > MAX_OPS_PER_BATCH) {
            return "ops must contain at most " + MAX_OPS_PER_BATCH + " entries";
        }
        for (int i = 0; i < ops.size(); i++) {
            String error = validateOp(ops.get(i), i);
            if (error != null) {
                return error;
            }
        }
        return null;
    }

    private static String validateOp(Object raw, int i) {
        if (!(raw instanceof Map<?, ?> op)) {
            return "ops[" + i + "] must be an object";
        }
        if (!(op.get("kind") instanceof String kind) || kind.isBlank()) {
            return "ops[" + i + "].kind is required";
        }
        if (!kind.startsWith("timeline.")) {
            return null; // 画布节点 kind 由前端归一映射，维持既有宽松透传
        }
        return switch (kind) {
            case "timeline.split" -> validateSplit(i, op);
            case "timeline.trim" -> validateTrim(i, op);
            case "timeline.removeClips" -> validateRemoveClips(i, op);
            case "timeline.moveClip" -> validateMoveClip(i, op);
            case "timeline.duplicateClips" -> validateDuplicateClips(i, op);
            case "timeline.updateClip" -> validateUpdateClip(i, op);
            case "timeline.addCaption" -> validateAddCaption(i, op);
            case "timeline.setTrackFlag" -> validateSetTrackFlag(i, op);
            default -> "ops[" + i + "].kind is not a supported timeline op: " + kind;
        };
    }

    // timeline.split {nodeId, atSeconds, clipIds?} — 在 atSeconds 处切开片段（可选限定 clipIds）。
    private static String validateSplit(int i, Map<?, ?> op) {
        String error = requireOnly(i, op, Set.of("kind", "nodeId", "atSeconds", "clipIds"));
        if (error == null) error = requireNodeId(op, i);
        if (error == null) error = requireSeconds(op, i, "atSeconds");
        if (error == null && op.get("clipIds") != null) error = requireClipIds(op, i);
        return error;
    }

    // timeline.trim {nodeId, clipId, edge:"start"|"end", toSeconds} — 把片段某边裁到 toSeconds。
    private static String validateTrim(int i, Map<?, ?> op) {
        String error = requireOnly(i, op, Set.of("kind", "nodeId", "clipId", "edge", "toSeconds"));
        if (error == null) error = requireNodeId(op, i);
        if (error == null) error = requireClipId(op, i);
        if (error == null) {
            Object edge = op.get("edge");
            if (!"start".equals(edge) && !"end".equals(edge)) {
                error = "ops[" + i + "].edge must be \"start\" or \"end\"";
            }
        }
        if (error == null) error = requireSeconds(op, i, "toSeconds");
        return error;
    }

    // timeline.removeClips {nodeId, clipIds[]} — 删除片段。
    private static String validateRemoveClips(int i, Map<?, ?> op) {
        String error = requireOnly(i, op, Set.of("kind", "nodeId", "clipIds"));
        if (error == null) error = requireNodeId(op, i);
        if (error == null) error = requireClipIds(op, i);
        return error;
    }

    // timeline.moveClip {nodeId, clipId, trackId?, startSeconds} — 移动片段（可跨轨）。
    private static String validateMoveClip(int i, Map<?, ?> op) {
        String error = requireOnly(i, op, Set.of("kind", "nodeId", "clipId", "trackId", "startSeconds"));
        if (error == null) error = requireNodeId(op, i);
        if (error == null) error = requireClipId(op, i);
        if (error == null) error = optionalNonBlankString(op, i, "trackId");
        if (error == null) error = requireSeconds(op, i, "startSeconds");
        return error;
    }

    // timeline.duplicateClips {nodeId, clipIds[], dtSeconds} — 复制片段并偏移 dtSeconds。
    private static String validateDuplicateClips(int i, Map<?, ?> op) {
        String error = requireOnly(i, op, Set.of("kind", "nodeId", "clipIds", "dtSeconds"));
        if (error == null) error = requireNodeId(op, i);
        if (error == null) error = requireClipIds(op, i);
        if (error == null) error = requireSeconds(op, i, "dtSeconds");
        return error;
    }

    // timeline.updateClip {nodeId, clipId, patch{title?,start?,duration?}} — 白名单补丁。
    private static String validateUpdateClip(int i, Map<?, ?> op) {
        String error = requireOnly(i, op, Set.of("kind", "nodeId", "clipId", "patch"));
        if (error == null) error = requireNodeId(op, i);
        if (error == null) error = requireClipId(op, i);
        if (error != null) return error;
        if (!(op.get("patch") instanceof Map<?, ?> patch) || patch.isEmpty()) {
            return "ops[" + i + "].patch must be a non-empty object";
        }
        // patch 白名单 = 前端 updateClip/moveClip/trimClip 可达字段全集：
        // title/text/volume/transitionOut/transitionMs 直改；start 重落位；duration 收时长。
        for (Object key : patch.keySet()) {
            if (!Set.of("title", "text", "volume", "transitionOut", "transitionMs", "start", "duration")
                    .contains(key)) {
                return "ops[" + i + "].patch has unknown field: " + key;
            }
        }
        if (patch.get("title") != null && !isNonBlank(patch.get("title"))) {
            return "ops[" + i + "].patch.title must be a non-empty string";
        }
        if (patch.get("text") != null && !(patch.get("text") instanceof String)) {
            return "ops[" + i + "].patch.text must be a string";
        }
        for (String numeric : List.of("start", "duration", "volume", "transitionMs")) {
            if (patch.get(numeric) != null && !isNumberish(patch.get(numeric))) {
                return "ops[" + i + "].patch." + numeric + " must be a number or a seconds string";
            }
        }
        Object transition = patch.get("transitionOut");
        if (transition != null && !"cut".equals(transition) && !"dissolve".equals(transition)) {
            return "ops[" + i + "].patch.transitionOut must be \"cut\" or \"dissolve\"";
        }
        return null;
    }

    // timeline.addCaption {nodeId, start, duration, text, title?} — 字幕轨加字幕。
    private static String validateAddCaption(int i, Map<?, ?> op) {
        String error = requireOnly(i, op, Set.of("kind", "nodeId", "start", "duration", "text", "title"));
        if (error == null) error = requireNodeId(op, i);
        if (error == null) error = requireSeconds(op, i, "start");
        if (error == null) error = requireSeconds(op, i, "duration");
        if (error == null) error = requireNonBlankString(op, i, "text");
        if (error == null) error = optionalNonBlankString(op, i, "title");
        return error;
    }

    // timeline.setTrackFlag {nodeId, trackId, muted?, hidden?, locked?, name?} — 至少改一个旗标。
    private static String validateSetTrackFlag(int i, Map<?, ?> op) {
        String error = requireOnly(i, op,
                Set.of("kind", "nodeId", "trackId", "muted", "hidden", "locked", "name"));
        if (error == null) error = requireNodeId(op, i);
        if (error == null) error = requireNonBlankString(op, i, "trackId");
        if (error != null) return error;
        boolean hasFlag = false;
        for (String flag : List.of("muted", "hidden", "locked")) {
            Object value = op.get(flag);
            if (value != null) {
                if (!(value instanceof Boolean)) {
                    return "ops[" + i + "]." + flag + " must be a boolean";
                }
                hasFlag = true;
            }
        }
        if (op.get("name") != null) {
            if (!isNonBlank(op.get("name"))) {
                return "ops[" + i + "].name must be a non-empty string";
            }
            hasFlag = true;
        }
        if (!hasFlag) {
            return "ops[" + i + "] must set at least one of muted/hidden/locked/name";
        }
        return null;
    }

    // ---- 通用 shape 检查 ----

    /** 未知字段拒收：op 只允许词表声明的键（kind 恒在列）。 */
    private static String requireOnly(int i, Map<?, ?> op, Set<String> allowed) {
        for (Object key : op.keySet()) {
            if (!(key instanceof String k) || !allowed.contains(k)) {
                return "ops[" + i + "] has unknown field: " + key;
            }
        }
        return null;
    }

    private static String requireNodeId(Map<?, ?> op, int i) {
        return isNonBlank(op.get("nodeId")) ? null : "ops[" + i + "].nodeId is required";
    }

    private static String requireClipId(Map<?, ?> op, int i) {
        return isNonBlank(op.get("clipId")) ? null : "ops[" + i + "].clipId is required";
    }

    private static String requireNonBlankString(Map<?, ?> op, int i, String field) {
        return isNonBlank(op.get(field)) ? null : "ops[" + i + "]." + field + " is required";
    }

    /** 可选字段：缺席合法，出现则必须是非空字符串。 */
    private static String optionalNonBlankString(Map<?, ?> op, int i, String field) {
        Object value = op.get(field);
        return value == null || isNonBlank(value)
                ? null : "ops[" + i + "]." + field + " must be a non-empty string";
    }

    /**
     * 秒字段：有限 number 或秒数字符串（"12.5" / "1:23" / "1:02:03.5"）。
     * 注意：这里只校验，绝不在 op map 上回写归一值——审批重放靠
     * grant.arguments().equals(parsedArgs) 精确匹配，改值会让批准的调用失配。
     * 字符串形态由前端 numberish 解析器原样消费（两侧词表/格式必须一致）。
     */
    private static String requireSeconds(Map<?, ?> op, int i, String field) {
        return isNumberish(op.get(field))
                ? null : "ops[" + i + "]." + field + " must be a number or a seconds string";
    }

    /** clipIds：非空数组，元素均为非空字符串。 */
    private static String requireClipIds(Map<?, ?> op, int i) {
        if (!(op.get("clipIds") instanceof List<?> ids) || ids.isEmpty()) {
            return "ops[" + i + "].clipIds must be a non-empty array";
        }
        for (int j = 0; j < ids.size(); j++) {
            if (!isNonBlank(ids.get(j))) {
                return "ops[" + i + "].clipIds[" + j + "] must be a non-empty string";
            }
        }
        return null;
    }

    private static boolean isNonBlank(Object value) {
        return value instanceof String s && !s.isBlank();
    }

    /**
     * numberish：有限 number，或可解析为秒的字符串——"12.5"、"-3"、"1:23"、"1:02:03.5"。
     * 与前端 agent-timeline-ops.ts 的 NUMBERISH_TEXT 保持同一词表。
     */
    private static boolean isNumberish(Object value) {
        if (value instanceof Number n) {
            return Double.isFinite(n.doubleValue());
        }
        return value instanceof String s && NUMBERISH_TEXT.matcher(s.trim()).matches();
    }

    private static final java.util.regex.Pattern NUMBERISH_TEXT = java.util.regex.Pattern.compile(
            "-?\\d+(?:\\.\\d+)?|(?:(\\d+):)?([0-5]?\\d):([0-5]?\\d(?:\\.\\d+)?)");
}
