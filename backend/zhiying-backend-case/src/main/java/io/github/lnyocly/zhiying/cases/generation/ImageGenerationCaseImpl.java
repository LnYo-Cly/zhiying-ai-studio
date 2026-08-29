package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class ImageGenerationCaseImpl implements IImageGenerationCase {
    private final ImageGenerationPort port;

    public ImageGenerationCaseImpl(ImageGenerationPort port) {
        this.port = port;
    }

    public boolean isConfigured() {
        return port.isConfigured();
    }

    public boolean isEditConfigured() {
        return port.isEditConfigured();
    }

    public List<StorageService.StoredFile> generate(String projectId, String model, String prompt, String size, int count)
            throws Exception {
        return port.generate(projectId, model, prompt, size, count);
    }

    public List<StorageService.StoredFile> edit(String projectId, String model, String prompt,
                                                List<String> sourceImages, String maskImage, String size, int n,
                                                Double strength)
            throws Exception {
        return port.edit(projectId, model, prompt, sourceImages, maskImage, size, n, strength);
    }
}
