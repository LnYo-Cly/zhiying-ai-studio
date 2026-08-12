package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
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

    public List<String> generate(String model, String prompt, String size, int count) throws Exception {
        return port.generate(model, prompt, size, count);
    }

    public String edit(String model, String prompt, String sourceImage, String size) throws Exception {
        return port.edit(model, prompt, sourceImage, size);
    }
}
