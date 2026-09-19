package io.github.lnyocly.zhiying.cases.story;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.story.dto.ScriptComposePromptsRequestDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptComposePromptsResponseDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateRequestDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseV2;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ScriptCaseImplTest {

    private final ObjectMapper json = new ObjectMapper();

    private ScriptCaseImpl caseWith(String llmOutput) {
        TextGenerationPort port = (userId, modelId, userText, history) -> new TextGenerationPort.ChatResult(
                llmOutput, "test", modelId, "http", 1, 1, true);
        return new ScriptCaseImpl(port, json, () -> "user-1");
    }

    private ScriptGenerateResponseV2 generate(String llmOutput) {
        return caseWith(llmOutput).generateStructured(
                new ScriptGenerateRequestDTO("主角在雨夜接到一通电话", null, null, null, true));
    }

    private static ScriptComposePromptsRequestDTO.ComposeShotDTO composeShot(int number) {
        return new ScriptComposePromptsRequestDTO.ComposeShotDTO(
                number, "CU", "low", "dolly-in", 85, "雨夜巷口近景", "侧逆光", "压抑克制",
                "他不会再回来了。", "雨声", 6.0);
    }

    private static ScriptComposePromptsRequestDTO composeRequest(
            ScriptComposePromptsRequestDTO.ComposeShotDTO... shots) {
        return new ScriptComposePromptsRequestDTO(List.of(shots), "赛博霓虹", "INT. 巷口 - 夜", null, null);
    }

    @Test
    void focalLengthBackfilledWithinRange() {
        ScriptGenerateResponseV2 response = generate("""
                {"scenes":[{"heading":"INT. 巷口 - 夜","synopsis":"s","body":"b","shots":[
                  {"shotSize":"CU","cameraAngle":"low","cameraMove":"dolly-in","focalLength":85,
                   "visual":"v","dialogue":"d","sfx":"x","durationSeconds":6}]}]}
                """);
        assertEquals(85, response.scenes().get(0).shots().get(0).focalLength());
    }

    @Test
    void focalLengthOutOfRangeOrMissingBecomesZero() {
        ScriptGenerateResponseV2 response = generate("""
                {"scenes":[{"heading":"INT. 巷口 - 夜","shots":[
                  {"focalLength":5,"visual":"v","durationSeconds":5},
                  {"focalLength":1000,"visual":"v","durationSeconds":5},
                  {"focalLength":"85mm","visual":"v","durationSeconds":5},
                  {"visual":"v","durationSeconds":5}]}]}
                """);
        List<Integer> focalLengths = response.scenes().get(0).shots().stream()
                .map(s -> s.focalLength()).toList();
        assertEquals(List.of(0, 0, 0, 0), focalLengths);
    }

    @Test
    void musicBackfilledPerScene() {
        ScriptGenerateResponseV2 response = generate("""
                {"scenes":[
                  {"heading":"INT. 巷口 - 夜","music":"低沉电子鼓点","shots":[{"visual":"v","durationSeconds":5}]},
                  {"heading":"EXT. 天台 - 日","shots":[{"visual":"v","durationSeconds":5}]}]}
                """);
        assertEquals("低沉电子鼓点", response.scenes().get(0).music());
        assertEquals("", response.scenes().get(1).music());
    }

    @Test
    void lightingAndPerformanceParsedAndBackfilled() {
        ScriptGenerateResponseV2 response = generate("""
                {"scenes":[{"heading":"INT. 巷口 - 夜","shots":[
                  {"visual":"v","lighting":"侧逆光，霓虹反光","performance":"压抑克制，手指颤抖","durationSeconds":5},
                  {"visual":"空镜","lighting":"冷蓝主调","durationSeconds":4}]}]}
                """);
        var shot1 = response.scenes().get(0).shots().get(0);
        assertEquals("侧逆光，霓虹反光", shot1.lighting());
        assertEquals("压抑克制，手指颤抖", shot1.performance());
        var shot2 = response.scenes().get(0).shots().get(1);
        assertEquals("冷蓝主调", shot2.lighting());
        assertEquals("", shot2.performance());
    }

    @Test
    void legacyOutputWithoutNewFieldsStillParses() {
        ScriptGenerateResponseV2 response = generate("""
                {"scenes":[{"heading":"INT. 屋内 - 日","synopsis":"s","body":"b","shots":[
                  {"shotSize":"MS","cameraAngle":"eye","cameraMove":"static",
                   "visual":"v","dialogue":"d","sfx":"x","durationSeconds":5}]}]}
                """);
        var shot = response.scenes().get(0).shots().get(0);
        assertEquals(0, shot.focalLength());
        assertEquals("", shot.lighting());
        assertEquals("", shot.performance());
        assertEquals("", response.scenes().get(0).music());
        assertEquals("MS", shot.shotSize());
    }

    @Test
    void castParsedPerShotAndMissingBackfillsEmpty() {
        ScriptGenerateResponseV2 response = generate("""
                {"scenes":[{"heading":"INT. 巷口 - 夜","shots":[
                  {"visual":"林晚回望","durationSeconds":5,"cast":["林晚","陈默"]},
                  {"visual":"空镜","durationSeconds":4},
                  {"visual":"路人","durationSeconds":3,"cast":"林晚"}]}]}
                """);
        var shots = response.scenes().get(0).shots();
        assertEquals(List.of("林晚", "陈默"), shots.get(0).cast());
        assertEquals(List.of(), shots.get(1).cast());
        assertEquals(List.of(), shots.get(2).cast()); // 非数组（字符串）容错为空
    }

    @Test
    void composePromptsParsesByNumber() {
        ScriptComposePromptsResponseDTO response = caseWith("""
                {"prompts":[{"number":1,"prompt":"雨夜巷口，低角度近景……"},{"number":2,"prompt":"天台远景……"}]}
                """).composePrompts(composeRequest(composeShot(1), composeShot(2)));
        assertEquals(2, response.prompts().size());
        assertEquals("雨夜巷口，低角度近景……", response.prompts().get(0).prompt());
        assertEquals("天台远景……", response.prompts().get(1).prompt());
    }

    @Test
    void composePromptsMissingShotBackfillsEmptyAndTruncatesExtras() {
        // LLM 只回了镜 2，还多回了未请求的镜 9 → 按请求镜号列表截齐，缺的空串
        ScriptComposePromptsResponseDTO response = caseWith("""
                {"prompts":[{"number":9,"prompt":"多余"},{"number":2,"prompt":"第二条"}]}
                """).composePrompts(composeRequest(composeShot(1), composeShot(2)));
        assertEquals(2, response.prompts().size());
        assertEquals(1, response.prompts().get(0).number());
        assertEquals("", response.prompts().get(0).prompt());
        assertEquals("第二条", response.prompts().get(1).prompt());
    }

    @Test
    void composePromptsUnparseableOutputYieldsAllEmpty() {
        ScriptComposePromptsResponseDTO response = caseWith("抱歉，我无法完成。")
                .composePrompts(composeRequest(composeShot(1)));
        assertEquals(1, response.prompts().size());
        assertEquals("", response.prompts().get(0).prompt());
    }
}
