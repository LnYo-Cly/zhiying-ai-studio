package io.github.lnyocly.zhiying.api.music.dto;

import jakarta.validation.constraints.NotBlank;

/** BGM 提交：字段与渠道 Suno 核心集对齐，原样透传。 */
public record SunoMusicRequestDTO(
        @NotBlank String projectId,
        String prompt,
        String tags,
        String title,
        String gptDescriptionPrompt,
        Boolean makeInstrumental,
        String negativeTags,
        /** 渠道模型版本（如 chirp-v4）；空用渠道默认。 */
        String mv
) {
}
