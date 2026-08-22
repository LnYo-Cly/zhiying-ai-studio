package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;

import java.util.List;

public interface IImageGenerationCase {
    boolean isConfigured();

    boolean isEditConfigured();

    List<StorageService.StoredFile> generate(String projectId, String model, String prompt, String size, int count)
            throws Exception;

    List<StorageService.StoredFile> edit(String projectId, String model, String prompt, String sourceImage, String size, int n)
            throws Exception;
}
