package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import java.util.List;

public interface ImageGenerationPort {
    boolean isConfigured();

    boolean isEditConfigured();

    List<String> generate(String model, String prompt, String size, int count) throws Exception;

    String edit(String model, String prompt, String sourceImage, String size) throws Exception;
}
