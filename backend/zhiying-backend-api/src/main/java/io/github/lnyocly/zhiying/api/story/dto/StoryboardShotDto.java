package io.github.lnyocly.zhiying.api.story.dto;

import java.util.List;

/**
 * A single storyboard shot in the scene/shot layered schema (V2).
 * Field names match the frontend {@code StoryboardShot} in
 * {@code web/lib/zhiying/workflow-types.ts}.
 */
public record StoryboardShotDto(
        String id,
        int number,
        String shotSize,
        String cameraAngle,
        String cameraMove,
        String visual,
        String lighting,
        String performance,
        String dialogue,
        String sfx,
        double durationSeconds,
        List<String> characterRefs,
        List<String> cast,
        String firstFrameNodeId,
        String continuityFromPrev,
        Integer focalLength
) {
    public StoryboardShotDto {
        characterRefs = characterRefs == null ? List.of() : characterRefs;
        cast = cast == null ? List.of() : cast;
        lighting = lighting == null ? "" : lighting;
        performance = performance == null ? "" : performance;
    }
}
