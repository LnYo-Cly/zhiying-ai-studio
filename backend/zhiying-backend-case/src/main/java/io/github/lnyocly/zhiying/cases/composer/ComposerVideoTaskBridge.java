package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerReference;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import org.springframework.stereotype.Component;

/**
 * Composer 视频模态桥：submit 时不进 media.generate，而是创建一条 generation 任务
 * （GenerationTaskPoller 异步驱动），提交保持 running，终态由
 * {@link io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort} 回调推进。
 *
 * <p>桥接发生在 Composer worker 的 120s 租约内，只做一次任务创建（纯 DB 写），
 * 绝不在租约内同步轮询视频结果。
 */
@Component
public class ComposerVideoTaskBridge {

    private final IGenerationTaskCase generationTasks;
    private final AssetContentReader assetContent;
    private final ObjectMapper objectMapper;

    public ComposerVideoTaskBridge(IGenerationTaskCase generationTasks, AssetContentReader assetContent,
                                   ObjectMapper objectMapper) {
        this.generationTasks = generationTasks;
        this.assetContent = assetContent;
        this.objectMapper = objectMapper;
    }

    /** Outcome of the deferral: the created generation task id, or a terminal failure. */
    public record Deferral(String taskId, String failureCode, String failureMessage) {
        public boolean failed() {
            return failureCode != null;
        }

        static Deferral failure(String code, String message) {
            return new Deferral(null, code, message);
        }
    }

    public Deferral defer(ComposerSubmission running, ComposerDraft draft, String modelId, String prompt) {
        try {
            GenerationRequestDTO request = new GenerationRequestDTO(
                    "generation-request.v1", draft.projectId(),
                    "composer_" + running.submissionId(), modelId, 1,
                    buildPackage(running, draft, prompt));
            return new Deferral(
                    generationTasks.create(request, request.idempotencyKey(), running.userId()).taskId(),
                    null, null);
        } catch (ApiProblem problem) {
            return Deferral.failure(problem.code(),
                    problem.getMessage() == null ? "视频生成任务创建失败。" : problem.getMessage());
        } catch (Exception exception) {
            return Deferral.failure("video_task_rejected", "视频生成任务创建失败：" + exception);
        }
    }

    /**
     * Canonical generation package: shot carries the prompt/duration/ratio; image references
     * (first-frame/image/last-frame slots) become {@code references[{url, refType}]} which the
     * video gateway maps onto inputImage / referenceImages.
     */
    private ObjectNode buildPackage(ComposerSubmission running, ComposerDraft draft, String prompt) {
        ObjectNode pkg = objectMapper.createObjectNode();
        pkg.put("composerSubmissionId", running.submissionId());
        ObjectNode shot = pkg.putObject("shot");
        shot.put("id", draft.nodeId() == null || draft.nodeId().isBlank() ? running.submissionId() : draft.nodeId());
        shot.put("prompt", prompt == null || prompt.isBlank() ? "composer video" : prompt);
        shot.put("targetSeconds", videoDuration(draft));
        String ratio = videoRatio(draft);
        if (ratio != null) shot.put("aspectRatio", ratio);
        String quality = videoQuality(draft);
        if (quality != null) shot.put("resolution", quality);
        ArrayNode references = pkg.putArray("references");
        for (ComposerReference reference : draft.references()) {
            String url = referenceUrl(draft, reference);
            if (url == null) continue;
            references.addObject()
                    .put("url", url)
                    .put("refType", refType(reference.slot()));
        }
        pkg.putArray("characters");
        pkg.putObject("scene");
        pkg.putArray("looseReferences");
        pkg.putObject("continuity");
        pkg.putArray("missingReferenceIds");
        return pkg;
    }

    /** 图片引用 → 供应商可拉取的 URL：优先临时公网 presign，不可用回落压缩 data URI。 */
    private String referenceUrl(ComposerDraft draft, ComposerReference reference) {
        if (!"image".equals(reference.sourceNodeKind())
                || reference.assetId() == null || reference.assetId().isBlank()) {
            return null;
        }
        String url = assetContent.presignGetUrl(draft.projectId(), reference.assetId(),
                ComposerMediaGenerator.EDIT_SOURCE_URL_TTL);
        if (url != null) return url;
        return ComposerMediaGenerator.editSourceDataUri(
                assetContent.read(draft.projectId(), reference.assetId()));
    }

    /** 网关 refType：first-frame/image → first_frame（inputImage），last-frame → last_frame，其余 reference。 */
    private static String refType(String slot) {
        if ("first-frame".equals(slot) || "image".equals(slot)) return "first_frame";
        if ("last-frame".equals(slot)) return "last_frame";
        return "reference";
    }

    private static int videoDuration(ComposerDraft draft) {
        if (draft.parameters().get("video") instanceof java.util.Map<?, ?> map
                && map.get("durationSeconds") instanceof Number number) {
            return Math.max(1, Math.min(15, number.intValue()));
        }
        return 5;
    }

    private static String videoRatio(ComposerDraft draft) {
        if (draft.parameters().get("video") instanceof java.util.Map<?, ?> map
                && map.get("ratio") instanceof String ratio && !ratio.isBlank()) {
            return ratio;
        }
        return null;
    }

    private static String videoQuality(ComposerDraft draft) {
        if (draft.parameters().get("video") instanceof java.util.Map<?, ?> map
                && map.get("quality") instanceof String quality && !quality.isBlank()) {
            return quality;
        }
        return null;
    }
}
