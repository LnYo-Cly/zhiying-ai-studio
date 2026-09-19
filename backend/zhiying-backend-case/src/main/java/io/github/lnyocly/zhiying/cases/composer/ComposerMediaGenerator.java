package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.AudioGenerationPort;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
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

    /** 编辑源图 base64 体积阈值：超过即缩放重编码（中转网关 ~330KB 起不稳）。 */
    private static final int EDIT_SOURCE_LIMIT_BYTES = 300 * 1024;

    /** 编辑源图 presigned URL 有效期：够一次生成调用即可，短窗口降低暴露面。 */
    static final java.time.Duration EDIT_SOURCE_URL_TTL = java.time.Duration.ofMinutes(15);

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
    private final AudioGenerationPort audioProvider;
    private final GeneratedAssetRegistrar generatedAssets;
    private final AssetContentReader assetContent;
    private final ProviderCallLogPort callLogger;

    public ComposerMediaGenerator(ImageGenerationPort imageProvider, AudioGenerationPort audioProvider,
                                  GeneratedAssetRegistrar generatedAssets,
                                  AssetContentReader assetContent, ProviderCallLogPort callLogger) {
        this.imageProvider = imageProvider;
        this.audioProvider = audioProvider;
        this.generatedAssets = generatedAssets;
        this.assetContent = assetContent;
        this.callLogger = callLogger;
    }

    public boolean supports(String modality) {
        if (generatedAssets == null) return false;
        if ("image".equals(modality)) return imageProvider != null;
        return "audio".equals(modality) && audioProvider != null;
    }

    /**
     * Run the provider, store every result under the owning project and register it as an
     * asset so the canvas can hydrate from {@code assetIds}.
     */
    /**
     * credentialOwner: 调用日志凭据归属（"platform" | "user:<userId>"）——
     * 由上游 resolve 的 BYOK 域判定传入，本层不再重复探测。
     */
    public Outcome generate(ComposerSubmission running, ComposerDraft draft, String modelId,
                            String prompt, String credentialOwner) {
        if ("audio".equals(draft.modality())) {
            return generateAudio(running, draft, modelId, prompt, credentialOwner);
        }
        if (!"image".equals(draft.modality())) {
            return Outcome.failure("model_unavailable", "该模态的 Composer 生成尚未接入：" + draft.modality());
        }
        List<StorageService.StoredFile> stored;
        long callStart = System.currentTimeMillis();
        try {
            // 图生图 / 编辑：draft 带源资产时走 edit 路径。
            // 多参考图（image 数组）+ 可选 mask（局部重绘，alpha 透明=编辑区）。
            // 源图/mask 优先临时公网 URL（存储端点公网可达）；预签名不可用回落压缩 data URI。
            // 上游对 n 支持不一（happyapi n≤3；chat2api 忽略 n 单张）：
            // 按「实际返回张数」累计补齐（忽略 n 的渠道逐张循环仍能凑满）。
            List<String> sourceAssetIds = sourceAssetIds(draft.parameters());
            if (!sourceAssetIds.isEmpty()) {
                List<String> sources = new ArrayList<>();
                for (String assetId : sourceAssetIds) {
                    String source = assetContent.presignGetUrl(draft.projectId(), assetId, EDIT_SOURCE_URL_TTL);
                    if (source != null) {
                        log.info("edit source via presigned url (asset={})", assetId);
                    } else {
                        log.info("edit source presign unavailable, falling back to data uri (asset={})", assetId);
                        source = editSourceDataUri(assetContent.read(draft.projectId(), assetId));
                    }
                    sources.add(source);
                }
                String maskAssetId = maskAssetId(draft.parameters());
                String mask = null;
                if (maskAssetId != null) {
                    mask = assetContent.presignGetUrl(draft.projectId(), maskAssetId, EDIT_SOURCE_URL_TTL);
                    if (mask == null) {
                        mask = editSourceDataUri(assetContent.read(draft.projectId(), maskAssetId));
                    }
                    log.info("edit mask attached (asset={})", maskAssetId);
                }
                int wanted = imageCount(draft.parameters());
                Double strength = imageStrength(draft.parameters());
                List<StorageService.StoredFile> accumulated = new ArrayList<>();
                while (accumulated.size() < wanted) {
                    int chunk = Math.min(3, wanted - accumulated.size());
                    List<StorageService.StoredFile> batch =
                            imageProvider.edit(running.userId(), draft.projectId(), modelId, prompt, sources, mask, imageSize(draft.parameters()), chunk, strength);
                    if (batch.isEmpty()) break;
                    accumulated.addAll(batch);
                }
                stored = accumulated;
            } else {
                stored = imageProvider.generate(running.userId(), draft.projectId(), modelId, prompt,
                        imageSize(draft.parameters()), imageCount(draft.parameters()));
            }
        } catch (IllegalStateException exception) {
            return Outcome.failure("model_unavailable",
                    exception.getMessage() == null ? "图片生成服务未配置。" : exception.getMessage());
        } catch (Exception exception) {
            log.warn("image generation failed for submission={} model={}: {}",
                    running.submissionId(), modelId, exception.toString(), exception);
            if (callLogger != null) callLogger.recordFailure(modelId, draft.modality(), draft.operation(),
                    "image-provider", "image", null, credentialOwner,
                    exception.getClass().getSimpleName(), exception.getMessage(),
                    System.currentTimeMillis() - callStart, running.submissionId());
            return Outcome.failure("provider_outcome_unknown", "外部生成结果无法确认，已停止重放并退还积分。");
        }
        if (callLogger != null) callLogger.recordSuccess(modelId, draft.modality(), draft.operation(),
                "image-provider", "image", null, credentialOwner,
                System.currentTimeMillis() - callStart, running.submissionId());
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

    /**
     * TTS / 语音克隆：response_format=url 同步合成后转存注册（与 image 同构，单条音频）。
     * 克隆参考音频走 parameters.audio.referenceAssetId：优先临时公网 presign，
     * 无 presign 回落 data URI（音频直接 base64，不做图片式缩放重编码）。
     */
    private Outcome generateAudio(ComposerSubmission running, ComposerDraft draft, String modelId,
                                  String prompt, String credentialOwner) {
        if (prompt == null || prompt.isBlank()) {
            return Outcome.failure("invalid_draft", "语音合成需要非空文本。");
        }
        // ponytail: TTS 在 composer 120s 租约内同步执行；云渠道秒级返回。
        // 本地 CPU 渠道（ChatterBox RTF≈13）长文本可能超租约被 reclaim 后 fail-closed；
        // 撞到再升级：拆句合成或复用视频桥式任务化，不预先建桥。
        String promptAudioUrl = null;
        String referenceAssetId = audioText(draft.parameters(), "referenceAssetId");
        if (referenceAssetId != null) {
            promptAudioUrl = assetContent.presignGetUrl(draft.projectId(), referenceAssetId, EDIT_SOURCE_URL_TTL);
            if (promptAudioUrl == null) {
                StorageService.StoredContent content = assetContent.read(draft.projectId(), referenceAssetId);
                String mime = content.contentType() == null || content.contentType().isBlank()
                        ? "audio/wav" : content.contentType().split(";")[0].trim();
                promptAudioUrl = "data:" + mime + ";base64,"
                        + java.util.Base64.getEncoder().encodeToString(content.content());
            }
            log.info("tts clone reference attached (asset={})", referenceAssetId);
        }
        long callStart = System.currentTimeMillis();
        StorageService.StoredFile stored;
        try {
            stored = audioProvider.synthesize(running.userId(), draft.projectId(), modelId, prompt,
                    audioText(draft.parameters(), "voice"), promptAudioUrl);
        } catch (IllegalStateException exception) {
            return Outcome.failure("model_unavailable",
                    exception.getMessage() == null ? "语音合成服务未配置。" : exception.getMessage());
        } catch (Exception exception) {
            log.warn("audio generation failed for submission={} model={}: {}",
                    running.submissionId(), modelId, exception.toString(), exception);
            if (callLogger != null) callLogger.recordFailure(modelId, draft.modality(), draft.operation(),
                    "audio-provider", "audio", null, credentialOwner,
                    exception.getClass().getSimpleName(), exception.getMessage(),
                    System.currentTimeMillis() - callStart, running.submissionId());
            return Outcome.failure("provider_outcome_unknown", "外部生成结果无法确认，已停止重放并退还积分。");
        }
        if (callLogger != null) callLogger.recordSuccess(modelId, draft.modality(), draft.operation(),
                "audio-provider", "audio", null, credentialOwner,
                System.currentTimeMillis() - callStart, running.submissionId());
        if (stored == null || stored.storageUri() == null || stored.storageUri().isBlank()) {
            return Outcome.failure("provider_empty_response", "语音服务没有返回可用结果。");
        }
        String assetId = generatedAssets.register(draft.projectId(), running.userId(), "audio", prompt, stored);
        if (assetId == null) {
            return Outcome.failure("asset_registration_failed", "生成结果未能登记为项目资产。");
        }
        return Outcome.success(List.of(assetId));
    }

    /** parameters.audio.{key}（字符串，空白视为缺省）。 */
    private static String audioText(Map<String, Object> parameters, String key) {
        if (parameters != null && parameters.get("audio") instanceof Map<?, ?> map) {
            if (map.get(key) instanceof String value && !value.isBlank()) return value;
        }
        return null;
    }

    /**
     * 编辑源图 data URI。中转网关对大 base64 不稳（约 330KB 起超时/错误流），
     * 超过 {@link #EDIT_SOURCE_LIMIT_BYTES} 的图先缩到最长边 1024 的 JPEG(0.85)。
     * 解码失败（如 ImageIO 不支持的格式）则原样返回。
     */
    static String editSourceDataUri(StorageService.StoredContent content) {
        byte[] bytes = content.content();
        String mime = content.contentType() == null || content.contentType().isBlank()
                ? "image/png" : content.contentType().split(";")[0].trim();
        if (bytes != null && bytes.length > EDIT_SOURCE_LIMIT_BYTES) {
            try {
                java.awt.image.BufferedImage image = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(bytes));
                if (image != null) {
                    double scale = Math.min(1.0, 1024.0 / Math.max(image.getWidth(), image.getHeight()));
                    java.awt.image.BufferedImage scaled = image;
                    if (scale < 1.0) {
                        int w = (int) Math.round(image.getWidth() * scale);
                        int h = (int) Math.round(image.getHeight() * scale);
                        scaled = new java.awt.image.BufferedImage(w, h, java.awt.image.BufferedImage.TYPE_INT_RGB);
                        java.awt.Graphics2D g = scaled.createGraphics();
                        g.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION, java.awt.RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                        g.drawImage(image, 0, 0, w, h, null);
                        g.dispose();
                    }
                    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                    javax.imageio.ImageIO.write(scaled, "jpg", out);
                    return "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(out.toByteArray());
                }
            } catch (Exception ignored) {
                // 解码/压缩失败走原样
            }
        }
        return "data:" + mime + ";base64," + java.util.Base64.getEncoder().encodeToString(bytes);
    }

    /** parameters.image.sourceAssetIds（图生图/编辑参考图，1~4 张，image 数组直传）。 */
    private static List<String> sourceAssetIds(Map<String, Object> parameters) {
        Object image = parameters == null ? null : parameters.get("image");
        if (image instanceof Map<?, ?> map && map.get("sourceAssetIds") instanceof List<?> list && !list.isEmpty()) {
            List<String> ids = new ArrayList<>();
            for (Object item : list) {
                if (item instanceof String value && !value.isBlank()) ids.add(value);
            }
            return ids.stream().limit(4).toList();
        }
        return List.of();
    }

    /** parameters.image.maskAssetId（局部重绘 mask：alpha 透明区=编辑处；仅 edits 端点支持）。 */
    private static String maskAssetId(Map<String, Object> parameters) {
        Object image = parameters == null ? null : parameters.get("image");
        if (image instanceof Map<?, ?> map && map.get("maskAssetId") instanceof String value && !value.isBlank()) {
            return value;
        }
        return null;
    }

    /**
     * parameters.image.referenceStrength（参考图遵循度，即梦式 0~100 整数），
     * 归一为网关 strength 0.0~1.0；缺省/越界夹取，null = 不传（渠道默认）。
     */
    static Double imageStrength(Map<String, Object> parameters) {
        Object image = parameters == null ? null : parameters.get("image");
        if (!(image instanceof Map<?, ?> map) || !(map.get("referenceStrength") instanceof Number number)) {
            return null;
        }
        int clamped = Math.max(0, Math.min(100, number.intValue()));
        return clamped / 100.0;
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
