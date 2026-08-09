package io.github.lnyocly.zhiying.trigger.http.composer;

import io.github.lnyocly.zhiying.api.composer.dto.ComposerDraftRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerQuoteResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionResponseDTO;
import io.github.lnyocly.zhiying.cases.composer.IComposerGenerationCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/composer")
public class ComposerGenerationController {
    private final IComposerGenerationCase composer;

    public ComposerGenerationController(IComposerGenerationCase composer) {
        this.composer = composer;
    }

    @PostMapping("/quote")
    public ComposerQuoteResponseDTO quote(@RequestBody ComposerDraftRequestDTO request) {
        return composer.quote(request);
    }

    @PostMapping("/submissions")
    public ComposerSubmissionResponseDTO submit(@RequestBody ComposerSubmissionRequestDTO request) {
        return composer.submit(request);
    }

    @GetMapping("/submissions/{submissionId}")
    public ComposerSubmissionResponseDTO get(@PathVariable String submissionId) {
        return composer.get(submissionId);
    }

    @PostMapping("/submissions/{submissionId}/cancel")
    public ComposerSubmissionResponseDTO cancel(@PathVariable String submissionId) {
        return composer.cancel(submissionId);
    }
}
