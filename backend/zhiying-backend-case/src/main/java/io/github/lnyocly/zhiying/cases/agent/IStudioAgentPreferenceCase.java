package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.ThinkingPreferenceRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ThinkingPreferenceResponseDTO;

public interface IStudioAgentPreferenceCase {
    ThinkingPreferenceResponseDTO getThinkingPreference(String modelId);

    ThinkingPreferenceResponseDTO saveThinkingPreference(ThinkingPreferenceRequestDTO request);
}
