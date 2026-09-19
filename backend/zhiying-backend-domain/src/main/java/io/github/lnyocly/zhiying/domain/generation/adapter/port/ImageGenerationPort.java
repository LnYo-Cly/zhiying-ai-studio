package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;

import java.util.List;

public interface ImageGenerationPort {
    boolean isConfigured();

    boolean isEditConfigured();

    /**
     * Generate images and persist them under {@code projectId}.
     *
     * <p>{@code userId} is the credential owner used for BYOK provider resolution; callers
     * must pass the acting user even when running off the request thread.
     *
     * <p>Returning the stored file (not just its URI) lets callers register the result as an
     * owned project asset without re-reading it from storage.
     */
    List<StorageService.StoredFile> generate(String userId, String projectId, String model,
                                             String prompt, String size, int count)
            throws Exception;

    /**
     * 图生图编辑。{@code strength} 为参考图遵循度，0.0~1.0（img2img 生态惯例），
     * null = 不传（渠道默认）；即梦式 0~100 由调用方归一。
     */
    List<StorageService.StoredFile> edit(String userId, String projectId, String model, String prompt,
                                        List<String> sourceImages, String maskImage, String size, int n,
                                        Double strength)
            throws Exception;
}
