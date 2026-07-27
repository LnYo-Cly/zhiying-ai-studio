package io.github.lnyocly.zhiying.script.api;

import io.github.lnyocly.zhiying.script.application.ScriptService;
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
 *   POST /api/v1/script/generate  → ScriptGenerateResponse
 * </pre>
 */
@RestController
@RequestMapping("/api/v1/script")
public class ScriptController {

    private static final Logger log = LoggerFactory.getLogger(ScriptController.class);

    private final ScriptService scriptService;

    public ScriptController(ScriptService scriptService) {
        this.scriptService = scriptService;
    }

    @PostMapping("/generate")
    public ResponseEntity<ScriptGenerateResponse> generate(@Valid @RequestBody ScriptGenerateRequest request) {
        log.info("script generate: style={}, modelId={}", request.style(), request.modelId());
        ScriptGenerateResponse response = scriptService.generate(request);
        return ResponseEntity.ok(response);
    }
}
