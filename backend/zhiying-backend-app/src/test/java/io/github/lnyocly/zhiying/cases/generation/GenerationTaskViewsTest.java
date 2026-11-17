package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Y9-G14 admin list detail: prompt summary and reference media identities are
 * extracted from the persisted request package; inline data: payloads never leak
 * into the list response.
 */
class GenerationTaskViewsTest {

    @Test
    void extractsPromptAndReferenceUrisFromThePersistedPackage() {
        GenerationTaskResponseDTO response = GenerationTaskViews.toResponse(task("""
                {"referencePackage":{
                  "shot":{"prompt":"  第一幕\\n  镜头   推进  "},
                  "references":[
                    {"url":"https://cdn.example/a.png","assetId":"ast_a"},
                    {"assetId":"ast_b"},
                    {"url":"data:image/png;base64,AAAAAAAA"}
                  ],
                  "images":["https://cdn.example/b.png"],
                  "videos":[{"uri":"https://cdn.example/c.mp4"}],
                  "inputAssets":[{"assetId":"ast_c"}]
                }}
                """));

        assertEquals("第一幕 镜头 推进", response.promptSummary());
        assertEquals(List.of(
                "https://cdn.example/a.png",
                "asset:ast_b",
                "[inline-media]",
                "https://cdn.example/b.png",
                "https://cdn.example/c.mp4",
                "asset:ast_c"), response.referenceUris());
    }

    @Test
    void prefersTopLevelPromptAndFallsBackToText() {
        assertEquals("顶层提示词", GenerationTaskViews.toResponse(task("""
                {"referencePackage":{"prompt":"顶层提示词","shot":{"prompt":"镜头提示词"}}}
                """)).promptSummary());
        assertEquals("文本提示词", GenerationTaskViews.toResponse(task("""
                {"referencePackage":{"text":"文本提示词"}}
                """)).promptSummary());
    }

    @Test
    void truncatesLongPromptsAndCapsReferencesAtEight() {
        String longPrompt = "长".repeat(300);
        String references = String.join(",",
                java.util.stream.IntStream.rangeClosed(1, 9)
                        .mapToObj(index -> "{\"url\":\"https://cdn.example/" + index + ".png\"}")
                        .toList());

        GenerationTaskResponseDTO response = GenerationTaskViews.toResponse(task(
                "{\"referencePackage\":{\"shot\":{\"prompt\":\"" + longPrompt + "\"},\"references\":["
                        + references + "]}}"));

        assertEquals(240, response.promptSummary().length());
        assertTrue(response.promptSummary().endsWith("…"));
        assertEquals(8, response.referenceUris().size());
        assertEquals("https://cdn.example/8.png", response.referenceUris().get(7));
    }

    @Test
    void blankPromptAndAbsentPackageStayNull() {
        assertNull(GenerationTaskViews.toResponse(task("{\"referencePackage\":{\"shot\":{\"prompt\":\"  \"}}}"))
                .promptSummary());
        assertNull(GenerationTaskViews.toResponse(task("not-json")).promptSummary());
        assertEquals(List.of(), GenerationTaskViews.toResponse(task("not-json")).referenceUris());
    }

    @Test
    void legacySeventeenArgumentConstructorStillBuildsTheResponse() {
        GenerationTaskResponseDTO legacy = new GenerationTaskResponseDTO(
                "generation-task.v1", "task_1", "project_1", null, "model",
                "queued", 1, null, List.of(), null,
                Instant.EPOCH, Instant.EPOCH, null, 0, "api", null, "user_1");

        assertNull(legacy.promptSummary());
        assertNull(legacy.referenceUris());
    }

    private static GenerationTask task(String requestPayloadJson) {
        Instant now = Instant.EPOCH;
        return new GenerationTask("task_1", "project_1", "shot_1", "model", 1,
                "api:task_1", "fingerprint", null, requestPayloadJson, "user_1",
                GenerationTaskStatus.QUEUED, null, List.of(), null, now, now, null, 0, null);
    }
}
