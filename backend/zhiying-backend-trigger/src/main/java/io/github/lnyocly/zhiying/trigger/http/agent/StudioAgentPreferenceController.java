package io.github.lnyocly.zhiying.trigger.http.agent;

import io.github.lnyocly.zhiying.api.agent.dto.ThinkingPreferenceRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ThinkingPreferenceResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.IStudioAgentPreferenceCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/studio/agent/preferences")
public class StudioAgentPreferenceController {
    private final IStudioAgentPreferenceCase preferences;

    public StudioAgentPreferenceController(IStudioAgentPreferenceCase preferences) {
        this.preferences = preferences;
    }

    @GetMapping("/thinking")
    public ThinkingPreferenceResponseDTO thinking(@RequestParam String modelId) {
        return preferences.getThinkingPreference(modelId);
    }

    @PutMapping("/thinking")
    public ThinkingPreferenceResponseDTO saveThinking(@RequestBody ThinkingPreferenceRequestDTO request) {
        return preferences.saveThinkingPreference(request);
    }
}
