package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import io.github.lnyocly.ai4j.platform.openai.tool.Tool;

import java.util.List;
import java.util.Map;

/** The model-facing request_generation contract (batch-first, legacy flat fields server-folded). */
final class GenerationIntentToolSpec {

    private GenerationIntentToolSpec() {
    }

    static Tool requestGeneration() {
        Tool.Function.Property items = property("array",
                "Array of 1-8 generation items. Each item: "
                        + "{modality:image|video, modelId:catalog id, prompt:string, "
                        + "spec:{aspectRatio?,durationSeconds?,resolution?,quality?,generateAudio?,count:1..4}, "
                        + "referenceAssetIds?:string[], episodeIndex?:int>=1}. "
                        + "At most 16 outputs per call (sum of spec.count). "
                        + "The server validates these limits; one item is a normal single generation.");
        Tool.Function.Property item = new Tool.Function.Property();
        item.setType("object");
        items.setItems(item);

        Tool.Function.Parameter parameters = new Tool.Function.Parameter();
        parameters.setType("object");
        parameters.setProperties(Map.of("items", items));
        parameters.setRequired(List.of("items"));

        Tool.Function function = new Tool.Function();
        function.setName(HostStudioToolExecutor.REQUEST_GENERATION);
        function.setDescription("Request one image/video generation batch (1-8 items, up to 16 outputs). "
                + "The host validates models, BYOK credentials, spec capabilities, references and credits; "
                + "may require per-item confirmation.");
        function.setParameters(parameters);

        Tool tool = new Tool();
        tool.setType("function");
        tool.setFunction(function);
        return tool;
    }

    private static Tool.Function.Property property(String type, String description) {
        Tool.Function.Property property = new Tool.Function.Property();
        property.setType(type);
        property.setDescription(description);
        return property;
    }
}
