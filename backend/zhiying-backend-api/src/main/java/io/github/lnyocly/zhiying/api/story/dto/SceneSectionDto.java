package io.github.lnyocly.zhiying.api.story.dto;

import java.util.List;

/**
 * A scene section in the scene/shot layered schema (V2), matching the frontend
 * {@code SceneSection} in {@code web/lib/zhiying/workflow-types.ts}.
 */
public record SceneSectionDto(
        String id,
        String heading,
        String synopsis,
        String body,
        String locationRef,
        List<String> characterRefs,
        List<StoryboardShotDto> shots,
        Boolean stale,
        String music
) {
    public SceneSectionDto {
        characterRefs = characterRefs == null ? List.of() : characterRefs;
        shots = shots == null ? List.of() : shots;
        music = music == null ? "" : music;
    }
}
