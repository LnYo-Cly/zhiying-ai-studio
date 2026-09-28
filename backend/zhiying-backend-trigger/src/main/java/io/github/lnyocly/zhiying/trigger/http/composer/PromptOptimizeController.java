package io.github.lnyocly.zhiying.trigger.http.composer;

import io.github.lnyocly.zhiying.cases.composer.PromptOptimizeCase;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 提示词优化器：创作页与节点 prompt 编辑器共用的结构化优化端点。 */
@RestController
@RequestMapping("/api/v1/composer/optimize")
public class PromptOptimizeController {

    private final PromptOptimizeCase optimize;

    public PromptOptimizeController(PromptOptimizeCase optimize) {
        this.optimize = optimize;
    }

    public record OptimizeReferenceRequestDTO(String kind, String title, String slot, Integer ordinal) {
    }

    public record OptimizePromptRequestDTO(
            String prompt,
            String mode,
            String targetModel,
            String generationMode,
            String optimizeModelId,
            List<OptimizeReferenceRequestDTO> references
    ) {
    }

    public record OptimizePromptResponseDTO(
            String optimizedPrompt,
            String negativePrompt,
            List<String> changes,
            List<String> assumptions,
            List<String> variants,
            String modelId
    ) {
    }

    @PostMapping
    public OptimizePromptResponseDTO optimize(@RequestBody OptimizePromptRequestDTO request) {
        List<PromptOptimizeCase.OptimizeReference> references = request.references() == null
                ? List.of()
                : request.references().stream()
                        .map(item -> new PromptOptimizeCase.OptimizeReference(
                                item.kind(), item.title(), item.slot(), item.ordinal()))
                        .toList();
        PromptOptimizeCase.OptimizeResult result = optimize.optimize(new PromptOptimizeCase.OptimizeRequest(
                request.prompt(), request.mode(), request.targetModel(), request.generationMode(),
                request.optimizeModelId(), references));
        return new OptimizePromptResponseDTO(result.optimizedPrompt(), result.negativePrompt(),
                result.changes(), result.assumptions(), result.variants(), result.modelId());
    }
}
