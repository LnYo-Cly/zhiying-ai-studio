package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.cases.generation.GenerationChargeOwner;
import io.github.lnyocly.zhiying.cases.generation.GenerationCreation;
import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerReference;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import org.springframework.stereotype.Component;

/**
 * Composer 视频模态桥：submit 时不进 media.generate，而是创建一条 generation 任务
 * （独立 worker 异步驱动），提交保持 running，终态由
 * {@link io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort} 回调推进。
 *
 * <p>桥接发生在 Composer worker 的 120s 租约内，只做一次任务创建（纯 DB 写），
 * 绝不在租约内同步轮询视频结果。
 *
 * <p>复用命中（W4b）时不会再有任务终态回调：桥同步把既有产物登记为本次提交的资产并返回
 * {@code reusedAssetId}，由 {@link ComposerGenerationCaseImpl} 用同一套终态写入器收尾
 * （本次没有 provider 花费，预留退还而非结算）。
 */
@Component
public class ComposerVideoTaskBridge {

    private final IGenerationTaskCase generationTasks;
    private final AssetContentReader assetContent;
    private final GeneratedAssetRegistrar generatedAssets;
    private final ObjectMapper objectMapper;

    public ComposerVideoTaskBridge(IGenerationTaskCase generationTasks, AssetContentReader assetContent,
                                   GeneratedAssetRegistrar generatedAssets, ObjectMapper objectMapper) {
        this.generationTasks = generationTasks;
        this.assetContent = assetContent;
        this.generatedAssets = generatedAssets;
        this.objectMapper = objectMapper;
    }

    /**
     * Outcome of the deferral: the created generation task id, a reused output asset id
     * (no queue/provider call — the caller must complete this submission), or a terminal failure.
     */
    public record Deferral(String taskId, String reusedAssetId, String failureCode, String failureMessage) {
        public boolean failed() {
            return failureCode != null;
        }

        public boolean reused() {
            return reusedAssetId != null;
        }

        static Deferral failure(String code, String message) {
            return new Deferral(null, null, code, message);
        }
    }

    public Deferral defer(ComposerSubmission running, ComposerDraft draft, String modelId, String prompt) {
        try {
            GenerationRequestDTO request = new GenerationRequestDTO(
                    "generation-request.v1", draft.projectId(),
                    "composer_" + running.submissionId(), modelId, 1,
                    buildPackage(running, draft, prompt));
            // 预留已由 composer_freeze+submissionId 持有：任务自身不再产生 gen_* 资金行。
            GenerationCreation creation = generationTasks.createWithReuse(
                    request, request.idempotencyKey(), running.userId(), GenerationChargeOwner.COMPOSER);
            if (!creation.reused()) {
                return new Deferral(creation.task().taskId(), null, null, null);
            }
            String assetId = generatedAssets.register(draft.projectId(), running.userId(), "video", null,
                    creation.reusedOutput());
            if (assetId == null) {
                return Deferral.failure("asset_registration_failed", "生成结果未能登记为项目资产。");
            }
            return new Deferral(null, assetId, null, null);
        } catch (ApiProblem problem) {
            return Deferral.failure(problem.code(),
                    problem.getMessage() == null ? "视频生成任务创建失败。" : problem.getMessage());
        } catch (Exception exception) {
            return Deferral.failure("video_task_rejected", "视频生成任务创建失败：" + exception);
        }
    }

    /**
     * Canonical generation package: shot carries the prompt/duration/ratio; image references
     * (first-frame/image/last-frame slots) become {@code references[{url,assetId,refType}]} which
     * the video gateway maps onto inputImage / referenceImages. {@code assetId} is the owned
     * identity the reuse fingerprint resolves server-side; the signed {@code url} is only the
     * delivery form for this provider call.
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
                    .put("assetId", reference.assetId())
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
