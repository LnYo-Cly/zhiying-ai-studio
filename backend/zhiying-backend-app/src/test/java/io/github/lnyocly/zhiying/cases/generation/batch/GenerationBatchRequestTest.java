package io.github.lnyocly.zhiying.cases.generation.batch;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationBatchRequest;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GenerationBatchRequestTest {

    @Test
    void legacyFlatArgumentsFoldIntoOneItemWithoutChangingTheirMeaning() {
        GenerationBatchRequest.Parsed batch = GenerationBatchRequest.parse(Map.of(
                "modality", "video",
                "modelId", "video-a",
                "prompt", "转身镜头",
                "aspectRatio", "9:16",
                "episodeIndex", 3));

        assertTrue(batch.legacy(), "modern=" + batch.items().size() + " errors=" + batch.structuralErrors());
        assertEquals(1, batch.items().size());
        GenerationBatchRequest.Item item = batch.items().get(0);
        assertEquals("video", item.modality());
        assertEquals("video-a", item.modelId());
        assertEquals("转身镜头", item.prompt());
        assertEquals("9:16", item.spec().get("aspectRatio"));
        assertEquals(1, item.count());
        assertEquals(3, item.episodeIndex());
        assertTrue(batch.structuralErrors().isEmpty(), batch.structuralErrors().toString());
    }

    @Test
    void eightItemsAndSixteenOutputsAreAccepted() {
        GenerationBatchRequest.Parsed batch = GenerationBatchRequest.parse(Map.of("items", items(8, 2)));

        assertEquals(8, batch.items().size());
        assertEquals(16, batch.totalCount());
        assertTrue(batch.structuralErrors().isEmpty(), batch.structuralErrors().toString());
    }

    @Test
    void ninthItemIsRejected() {
        GenerationBatchRequest.Parsed batch = GenerationBatchRequest.parse(Map.of("items", items(9, 1)));

        assertTrue(batch.structuralErrors().stream().anyMatch(e -> e.contains("1..8")), batch.structuralErrors().toString());
    }

    @Test
    void seventeenTotalOutputsAreRejected() {
        List<Map<String, Object>> items = items(5, 4);
        items.add(item(5, 1));
        GenerationBatchRequest.Parsed batch = GenerationBatchRequest.parse(Map.of("items", items));

        assertTrue(batch.structuralErrors().stream().anyMatch(e -> e.contains("16")), batch.structuralErrors().toString());
    }

    @Test
    void countOutsideOneToFourIsRejected() {
        GenerationBatchRequest.Parsed batch = GenerationBatchRequest.parse(Map.of("items", List.of(item(0, 5))));

        assertTrue(batch.structuralErrors().stream().anyMatch(e -> e.contains("1..4")), batch.structuralErrors().toString());
    }

    @Test
    void itemIndexIsTheArrayPositionNotAClientSuppliedId() {
        Map<String, Object> withFakeIndex = new LinkedHashMap<>(item(0, 1));
        withFakeIndex.put("index", 7);
        withFakeIndex.put("itemId", "made-up");

        GenerationBatchRequest.Parsed batch = GenerationBatchRequest.parse(Map.of("items", List.of(withFakeIndex)));

        assertEquals(0, batch.items().get(0).index());
    }

    private static List<Map<String, Object>> items(int count, int each) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            items.add(item(i, each));
        }
        return items;
    }

    private static Map<String, Object> item(int index, int count) {
        return Map.of(
                "modality", "video",
                "modelId", "video-a",
                "prompt", "镜头 " + index,
                "spec", Map.of("aspectRatio", "9:16", "count", count));
    }
}
