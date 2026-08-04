package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.TtsRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.TtsResponseDTO;

public interface IAudioCase {
    boolean isConfigured();

    TtsResponseDTO tts(TtsRequestDTO request);
}
