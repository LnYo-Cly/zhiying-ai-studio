package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import io.github.lnyocly.ai4j.platform.openai.image.entity.ImageGeneration;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** Agnes 收 1K-4K 档位 + 比例；比例原值透传，21:9 不得约成 7:3 后丢失。 */
class ImageGenerationAdapterSizeTest {

    @Test
    void neutralSizeCarriesRatioVerbatim() {
        ImageGeneration request = agnes("21:9@2k");
        assertEquals("2K", request.getSize());
        assertEquals("21:9", request.getExtraBody().get("ratio"));
    }

    @Test
    void tierOnlyOrUnsupportedRatioSendsNoRatio() {
        ImageGeneration tierOnly = agnes("@1k");
        assertEquals("1K", tierOnly.getSize());
        assertNull(extra(tierOnly, "ratio"));
        assertNull(extra(agnes("5:4@3k"), "ratio"));
        assertEquals("2K", agnes("16:9@").getSize());
    }

    @Test
    void exactPixelsMatchRatioByShapeNotByReducedText() {
        ImageGeneration wide = agnes("2520x1080");
        assertEquals("2K", wide.getSize());
        assertEquals("21:9", wide.getExtraBody().get("ratio"));
        assertEquals("1000x777", agnes("1000x777").getSize());
    }

    @Test
    void otherDialectsOnlyReceiveExactPixels() {
        assertEquals("1024x1536", ImageGenerationAdapter.exactSize("1024x1536"));
        assertNull(ImageGenerationAdapter.exactSize("16:9@1k"));
        assertNull(ImageGenerationAdapter.exactSize(null));
    }

    private static ImageGeneration agnes(String size) {
        var builder = ImageGeneration.builder().model("agnes-image-2.5-flash").prompt("p");
        ImageGenerationAdapter.applyAgnesSize(builder, size);
        return builder.build();
    }

    private static Object extra(ImageGeneration request, String key) {
        return request.getExtraBody() == null ? null : request.getExtraBody().get(key);
    }
}
