package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Media generation for the Composer boundary.
 *
 * <p>Kept out of {@link ComposerGenerationCaseImpl} so the case keeps owning the shared
 * lifecycle (quote, freeze, claim, terminal state) while each modality's provider call and
 * asset registration live here.
 *
 * <p>Only modalities that can actually run are reported as supported: the Composer must not
 * accept a submission it cannot finish.
 */
@Component
public class ComposerMediaGenerator {

    private static final Logger log = LoggerFactory.getLogger(ComposerMediaGenerator.class);

    /** Outcome of one media run: either registered asset ids, or a terminal failure. */
    public record Outcome(List<String> assetIds, String failureCode, String failureMessage) {
        public boolean failed() {
            return failureCode != null;
        }

        static Outcome success(List<String> assetIds) {
            return new Outcome(assetIds, null, null);
        }

        static Outcome failure(String code, String message) {
            return new Outcome(List.of(), code, message);
        }
    }

    private final ImageGenerationPort imageProvider;
    private final GeneratedAssetRegistrar generatedAssets;
    private final AssetContentReader assetContent;
    private final ProviderCallLogPort callLogger;

    public ComposerMediaGenerator(ImageGenerationPort imageProvider, GeneratedAssetRegistrar generatedAssets,
                                  AssetContentReader assetContent, ProviderCallLogPort callLogger) {
        this.imageProvider = imageProvider;
        this.generatedAssets = generatedAssets;
        this.assetContent = assetContent;
        this.callLogger = callLogger;
    }

    public boolean supports(String modality) {
        return "image".equals(modality) && imageProvider != null && generatedAssets != null;
    }

    /**
     * Run the provider, store every result under the owning project and register it as an
     * asset so the canvas can hydrate from {@code assetIds}.
     */
    public Outcome generate(ComposerSubmission running, ComposerDraft draft, String modelId, String prompt) {
        if (!"image".equals(draft.modality())) {
            return Outcome.failure("model_unavailable", "该模态的 Composer 生成尚未接入：" + draft.modality());
        }
        List<StorageService.StoredFile> stored;
        long callStart = System.currentTimeMillis();
        try {
            // 图生图 / 编辑：draft 带源资产时走 edit 路径
            String sourceAssetId = firstSourceAssetId(draft.parameters());
            if (sourceAssetId != null) {
                StorageService.StoredContent content = assetContent.read(draft.projectId(), sourceAssetId);
                String mime = content.contentType() == null || content.contentType().isBlank()
                        ? "image/png" : content.contentType().split(";")[0].trim();
                String dataUri = "data:" + mime + ";base64,"
                        + java.util.Base64.getEncoder().encodeToString(content.content());
                StorageService.StoredFile edited = imageProvider.edit(draft.projectId(), modelId, prompt, dataUri, null);
                stored = List.of(edited);
            } else {
                stored = imageProvider.generate(draft.projectId(), modelId, prompt,
                        imageSize(draft.parameters()), imageCount(draft.parameters()));
            }
        } catch (IllegalStateException exception) {
            return Outcome.failure("model_unavailable",
                    exception.getMessage() == null ? "图片生成服务未配置。" : exception.getMessage());
        } catch (Exception exception) {
            log.warn("image generation failed for submission={} model={}: {}",
                    running.submissionId(), modelId, exception.toString(), exception);
            if (callLogger != null) callLogger.recordFailure(modelId, draft.modality(), draft.operation(),
                    "image-provider", "image", null,
                    exception.getClass().getSimpleName(), exception.getMessage(),
                    System.currentTimeMillis() - callStart, running.submissionId());
            return Outcome.failure("provider_outcome_unknown", "外部生成结果无法确认，已停止重放并退还积分。");
        }
        if (callLogger != null) callLogger.recordSuccess(modelId, draft.modality(), draft.operation(),
                "image-provider", "image", null, System.currentTimeMillis() - callStart, running.submissionId());
        if (stored == null || stored.isEmpty()) {
            return Outcome.failure("provider_empty_response", "图片服务没有返回可用结果。");
        }
        List<String> assetIds = new ArrayList<>();
        for (StorageService.StoredFile file : stored) {
            String assetId = generatedAssets.register(
                    draft.projectId(), running.userId(), "image", prompt, file);
            if (assetId != null) {
                assetIds.add(assetId);
            }
        }
        if (assetIds.isEmpty()) {
            return Outcome.failure("asset_registration_failed", "生成结果未能登记为项目资产。");
        }
        return Outcome.success(assetIds);
    }

    /** parameters.image.sourceAssetIds 的首个（图生图/编辑源图）。 */
    private static String firstSourceAssetId(Map<String, Object> parameters) {
        Object image = parameters == null ? null : parameters.get("image");
        if (image instanceof Map<?, ?> map && map.get("sourceAssetIds") instanceof List<?> list && !list.isEmpty()) {
            Object first = list.get(0);
            return first instanceof String value && !value.isBlank() ? value : null;
        }
        return null;
    }

    /**
     * The gateway expects a pixel size; an aspect ratio alone is not one, so only explicit
     * {@code WxH} values are forwarded.
     */
    private static String imageSize(Map<String, Object> parameters) {
        Object image = parameters == null ? null : parameters.get("image");
        if (image instanceof Map<?, ?> map) {
            Object resolution = map.get("resolution");
            if (resolution instanceof String text && text.contains("x")) return text;
            Object ratio = map.get("ratio");
            if (ratio instanceof String text && text.contains("x")) return text;
        }
        return null;
    }

    private static int imageCount(Map<String, Object> parameters) {
        Object image = parameters == null ? null : parameters.get("image");
        if (image instanceof Map<?, ?> map && map.get("count") instanceof Number number) {
            return Math.max(1, Math.min(4, number.intValue()));
        }
        return 1;
    }
}
