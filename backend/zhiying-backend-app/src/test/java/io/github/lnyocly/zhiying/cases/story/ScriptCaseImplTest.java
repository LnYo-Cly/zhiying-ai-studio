package io.github.lnyocly.zhiying.cases.story;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateRequestDTO;
import io.github.lnyocly.zhiying.api.story.dto.ScriptGenerateResponseV2;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ScriptCaseImplTest {

    private final ObjectMapper json = new ObjectMapper();

    private ScriptCaseImpl caseWith(String llmOutput) {
        TextGenerationPort port = (modelId, userText, history) -> new TextGenerationPort.ChatResult(
                llmOutput, "test", modelId, "http", 1, 1, true);
        return new ScriptCaseImpl(port, json);
    }

    private ScriptGenerateResponseV2 generate(String llmOutput) {
        return caseWith(llmOutput).generateStructured(
                new ScriptGenerateRequestDTO("主角在雨夜接到一通电话", null, null, null, true));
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
    void legacyOutputWithoutNewFieldsStillParses() {
        ScriptGenerateResponseV2 response = generate("""
                {"scenes":[{"heading":"INT. 屋内 - 日","synopsis":"s","body":"b","shots":[
                  {"shotSize":"MS","cameraAngle":"eye","cameraMove":"static",
                   "visual":"v","dialogue":"d","sfx":"x","durationSeconds":5}]}]}
                """);
        var shot = response.scenes().get(0).shots().get(0);
        assertEquals(0, shot.focalLength());
        assertEquals("", response.scenes().get(0).music());
        assertEquals("MS", shot.shotSize());
    }
}
