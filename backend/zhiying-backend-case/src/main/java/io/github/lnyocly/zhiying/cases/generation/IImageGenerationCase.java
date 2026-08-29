package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;

import java.util.List;

public interface IImageGenerationCase {
    boolean isConfigured();

    boolean isEditConfigured();

    List<StorageService.StoredFile> generate(String projectId, String model, String prompt, String size, int count)
            throws Exception;

    /** {@code strength}：参考图遵循度 0.0~1.0，null = 不传。 */
    List<StorageService.StoredFile> edit(String projectId, String model, String prompt,
                                          List<String> sourceImages, String maskImage, String size, int n,
                                          Double strength)
            throws Exception;
}
