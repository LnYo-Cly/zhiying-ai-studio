package io.github.lnyocly.zhiying.cases.generation;

import java.util.List;

public interface IImageGenerationCase {
    boolean isConfigured();

    boolean isEditConfigured();

    List<String> generate(String model, String prompt, String size, int count) throws Exception;

    String edit(String model, String prompt, String sourceImage, String size) throws Exception;
}
