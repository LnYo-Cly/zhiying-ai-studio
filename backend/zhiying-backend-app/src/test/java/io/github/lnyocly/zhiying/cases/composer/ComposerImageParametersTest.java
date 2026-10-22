package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 图片参数合同 v1：按模型 schema 校验，尺寸以中性串交给适配器，比例原值不约分。 */
class ComposerImageParametersTest {

    private static final Map<String, Object> AGNES = Map.of("parameterSchema", Map.of("image", Map.of(
            "ratio", Map.of("enum", List.of("Auto", "1:1", "16:9", "21:9")),
            "resolution", Map.of("enum", List.of("1k", "2k", "3k", "4k")),
            "count", Map.of("type", "integer", "min", 1, "max", 4))));

    @Test
    void outOfSchemaValuesAreRejectedReadably() {
        ComposerProblem ratio = assertThrows(ComposerProblem.class,
                () -> ComposerImageParameters.validate(image(Map.of("ratio", "5:4")), AGNES));
        assertEquals("invalid_parameter", ratio.code());
        assertTrue(ratio.getMessage().contains("image.ratio"));

        assertThrows(ComposerProblem.class,
                () -> ComposerImageParameters.validate(image(Map.of("count", 9)), AGNES));
        assertThrows(ComposerProblem.class,
                () -> ComposerImageParameters.validate(image(Map.of("count", "2")), AGNES));
    }

    @Test
    void inSchemaOrUndeclaredValuesPass() {
        assertDoesNotThrow(() -> ComposerImageParameters.validate(
                image(Map.of("ratio", "21:9", "resolution", "2k", "count", 4, "sourceAssetIds", List.of())), AGNES));
        // 无 schema 的模型不校验（兼容存量目录）。
        assertDoesNotThrow(() -> ComposerImageParameters.validate(image(Map.of("ratio", "5:4")), Map.of()));
    }

    @Test
    void sizeKeepsRatioVerbatimAndExactPixelsWin() {
        assertEquals("21:9@2k", ComposerImageParameters.size(image(Map.of("ratio", "21:9", "resolution", "2K"))));
        assertEquals("@1k", ComposerImageParameters.size(image(Map.of("ratio", "Auto", "resolution", "1k"))));
        assertEquals("1024x1536", ComposerImageParameters.size(image(Map.of("ratio", "2:3", "resolution", "1024x1536"))));
        assertNull(ComposerImageParameters.size(image(Map.of("ratio", "Auto"))));
        assertNull(ComposerImageParameters.size(Map.of()));
    }

    private static Map<String, Object> image(Map<String, Object> fields) {
        return Map.of("image", fields);
    }
}
