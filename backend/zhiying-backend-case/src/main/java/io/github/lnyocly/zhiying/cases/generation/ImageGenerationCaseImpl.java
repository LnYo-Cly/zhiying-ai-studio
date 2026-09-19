package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class ImageGenerationCaseImpl implements IImageGenerationCase {
    private final ImageGenerationPort port;
    private final CurrentUserPort currentUser;

    public ImageGenerationCaseImpl(ImageGenerationPort port, CurrentUserPort currentUser) {
        this.port = port;
        this.currentUser = currentUser;
    }

    public boolean isConfigured() {
        return port.isConfigured();
    }

    public boolean isEditConfigured() {
        return port.isEditConfigured();
    }

    public List<StorageService.StoredFile> generate(String projectId, String model, String prompt, String size, int count)
            throws Exception {
        return port.generate(currentUser.userId(), projectId, model, prompt, size, count);
    }

    public List<StorageService.StoredFile> edit(String projectId, String model, String prompt,
                                                List<String> sourceImages, String maskImage, String size, int n,
                                                Double strength)
            throws Exception {
        return port.edit(currentUser.userId(), projectId, model, prompt, sourceImages, maskImage, size, n, strength);
    }
}
