package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** G11「解析→分镜」：模型文本容错解析 + 未配置渠道的错误语义。 */
class ShotListParseCaseTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void parsesCleanJsonArray() {
        String raw = """
                [
                  {"title":"雨中对峙","shotSize":"MS","cameraMove":"static","visual":"两人雨中对峙","dialogue":"别过来","sfx":"雨声","durationSeconds":5},
                  {"title":"推门而入","shotSize":"CU","cameraMove":"dolly-in","visual":"手推门的特写","durationSeconds":3}
                ]
                """;
        List<IShotListParseCase.ShotItem> shots = ShotListParseCaseImpl.parseShots(raw, mapper);
        assertEquals(2, shots.size());
        assertEquals(1, shots.get(0).index());
        assertEquals("雨中对峙", shots.get(0).title());
        assertEquals("MS", shots.get(0).shotSize());
        assertEquals("static", shots.get(0).cameraMove());
        assertEquals("别过来", shots.get(0).dialogue());
        assertEquals(5.0, shots.get(0).durationSeconds());
        assertEquals(2, shots.get(1).index());
    }

    @Test
    void parsesFencedArrayWithPreamble() {
        String raw = "以下是分镜：\n```json\n[{\"visual\":\"天台风起\",\"shotSize\":\"WS\"}]\n```";
        List<IShotListParseCase.ShotItem> shots = ShotListParseCaseImpl.parseShots(raw, mapper);
        assertEquals(1, shots.size());
        assertEquals("天台风起", shots.get(0).visual());
        assertEquals("WS", shots.get(0).shotSize());
        // 缺省字段回退
        assertEquals("static", shots.get(0).cameraMove());
        assertEquals("镜头 1", shots.get(0).title());
    }

    @Test
    void dropsShotsWithoutVisualAndCapsAtMax() {
        StringBuilder raw = new StringBuilder("[");
        for (int i = 0; i < 15; i++) {
            if (i > 0) raw.append(',');
            raw.append("{\"visual\":\"镜").append(i).append("\"}");
        }
        raw.append(",{\"title\":\"缺 visual 的丢\"}]");
        List<IShotListParseCase.ShotItem> shots = ShotListParseCaseImpl.parseShots(raw.toString(), mapper);
        assertEquals(ShotListParseCaseImpl.MAX_SHOTS, shots.size());
        assertEquals(12, shots.get(11).index());
    }

    @Test
    void returnsEmptyOnGarbage() {
        assertTrue(ShotListParseCaseImpl.parseShots("模型闲聊，没有 JSON", mapper).isEmpty());
        assertTrue(ShotListParseCaseImpl.parseShots("[{\"not\":\"shots\"}]", mapper).isEmpty());
        assertTrue(ShotListParseCaseImpl.parseShots("", mapper).isEmpty());
    }

    @Test
    void unconfiguredChannelThrowsServiceUnavailable() {
        ShotListParseCaseImpl impl = new ShotListParseCaseImpl(mapper, null,
                "https://api.unorouter.com", "", "qwen-3.8-27b:free");
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> impl.parse(new IShotListParseCase.ShotListRequest(null, "https://x/v.mp4", "video")));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, problem.status());
        assertEquals("shot_list_unconfigured", problem.code());
    }

    @Test
    void missingMediaAddressThrowsBadRequest() {
        ShotListParseCaseImpl impl = new ShotListParseCaseImpl(mapper, null,
                "https://api.unorouter.com", "key", "qwen-3.8-27b:free");
        ApiProblem problem = assertThrows(ApiProblem.class,
                () -> impl.parse(new IShotListParseCase.ShotListRequest(null, null, "video")));
        assertEquals(HttpStatus.BAD_REQUEST, problem.status());
        assertEquals("invalid_request", problem.code());
    }
}
