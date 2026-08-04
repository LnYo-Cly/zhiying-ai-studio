package io.github.lnyocly.zhiying.cases.story;

import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateRequestDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseDTO;

public interface IScriptCase {
    ScriptGenerateResponseDTO generate(ScriptGenerateRequestDTO request);
}
