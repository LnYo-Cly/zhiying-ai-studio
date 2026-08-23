package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;

import java.util.List;

public interface ImageGenerationPort {
    boolean isConfigured();

    boolean isEditConfigured();

    /**
     * Generate images and persist them under {@code projectId}.
     *
     * <p>Returning the stored file (not just its URI) lets callers register the result as an
     * owned project asset without re-reading it from storage.
     */
    List<StorageService.StoredFile> generate(String projectId, String model, String prompt, String size, int count)
            throws Exception;

    List<StorageService.StoredFile> edit(String projectId, String model, String prompt,
                                        List<String> sourceImages, String maskImage, String size, int n)
            throws Exception;
}
