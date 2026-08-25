package io.github.lnyocly.zhiying.trigger.http.story;

import io.github.lnyocly.zhiying.cases.story.IScriptCase;
import io.github.lnyocly.zhiying.api.story.dto.*;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST endpoint for script (storyboard) generation.
 *
 * <pre>
 *   POST /api/v1/script/generate          → ScriptGenerateResponseDTO (structured=true → ScriptGenerateResponseV2)
 *   POST /api/v1/script/compose-prompts   → ScriptComposePromptsResponseDTO (G17 AI 合成提示词, batch ≤12 shots)
 * </pre>
 */
@RestController
@RequestMapping("/api/v1/script")
public class ScriptController {

    private static final Logger log = LoggerFactory.getLogger(ScriptController.class);

    private final IScriptCase scriptService;

    public ScriptController(IScriptCase scriptService) {
        this.scriptService = scriptService;
    }

    @PostMapping("/generate")
    public ResponseEntity<?> generate(@Valid @RequestBody ScriptGenerateRequestDTO request) {
        log.info("script generate: style={}, modelId={}, structured={}",
                request.style(), request.modelId(), request.structured());
        if (Boolean.TRUE.equals(request.structured())) {
            return ResponseEntity.ok(scriptService.generateStructured(request));
        }
        return ResponseEntity.ok(scriptService.generate(request));
    }

    @PostMapping("/compose-prompts")
    public ResponseEntity<ScriptComposePromptsResponseDTO> composePrompts(
            @Valid @RequestBody ScriptComposePromptsRequestDTO request) {
        log.info("script compose prompts: shots={}, styleContext={}, sceneHeading={}, modelId={}",
                request.shots().size(), request.styleContext(), request.sceneHeading(), request.modelId());
        return ResponseEntity.ok(scriptService.composePrompts(request));
    }
}
