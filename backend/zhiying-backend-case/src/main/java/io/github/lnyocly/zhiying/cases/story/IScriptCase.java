package io.github.lnyocly.zhiying.cases.story;

import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateRequestDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseV2;

public interface IScriptCase {
    ScriptGenerateResponseDTO generate(ScriptGenerateRequestDTO request);

    /** V2: scene/shot layered storyboard; throws IllegalStateException with a clear message on parse failure. */
    ScriptGenerateResponseV2 generateStructured(ScriptGenerateRequestDTO request);
}
