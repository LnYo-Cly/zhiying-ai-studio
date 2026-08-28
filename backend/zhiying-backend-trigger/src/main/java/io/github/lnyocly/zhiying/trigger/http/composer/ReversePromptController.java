package io.github.lnyocly.zhiying.trigger.http.composer;

import io.github.lnyocly.zhiying.cases.composer.ReversePromptCase;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 反推提示词（P-backlog）：媒体（图/视频）→ 多模态 LLM → AI 绘画提示词。 */
@RestController
@RequestMapping("/api/v1/composer/reverse-prompt")
public class ReversePromptController {

    private final ReversePromptCase reversePrompt;

    public ReversePromptController(ReversePromptCase reversePrompt) {
        this.reversePrompt = reversePrompt;
    }

    public record ReversePromptRequestDTO(String storageUri, String url, String kind) {
    }

    public record ReversePromptResponseDTO(String prompt) {
    }

    @PostMapping
    public ReversePromptResponseDTO reverse(@RequestBody ReversePromptRequestDTO request) {
        return new ReversePromptResponseDTO(
                reversePrompt.reverse(new ReversePromptCase.ReverseRequest(
                        request.storageUri(), request.url(), request.kind())));
    }
}
