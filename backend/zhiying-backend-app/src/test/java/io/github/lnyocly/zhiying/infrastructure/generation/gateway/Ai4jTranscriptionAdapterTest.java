package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import com.alibaba.fastjson2.JSON;
import io.github.lnyocly.ai4j.exception.AiClientException;
import io.github.lnyocly.ai4j.exception.AiServerErrorException;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TextToSpeech;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.Transcription;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TranscriptionResponse;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.Translation;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TranslationResponse;
import io.github.lnyocly.ai4j.service.IAudioService;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AsrTranscriptionPort;
import io.github.lnyocly.zhiying.types.error.ServiceProblem;
import org.junit.jupiter.api.Test;

import java.io.InputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * ASR 网关适配：真实 verbose_json fixture 走 ai4j（fastjson2）反序列化路径 →
 * 映射/校验出域模型；异常按 HTTP status 映到契约错误码，不降级。
 */
class Ai4jTranscriptionAdapterTest {

    /** 硅基流动 XingChenASR-Diarize verbose_json 实测形态（type 字段被 SDK 丢弃、id 为字符串）。 */
    private static final String FIXTURE = """
            {"task":"transcribe","language":"zh","duration":7.68,
             "text":"欢迎来到知影。",
             "segments":[{"type":"transcript.text.segment","id":"0","start":0.08,"end":6.8,
                          "text":"欢迎来到知影。","speaker":"1"}]}
            """;

    @Test
    void mapsVerboseJsonFixtureToSegmentsWithSpeaker() throws Exception {
        // 与 SDK 相同的 fastjson2 解析路径：真实响应体 → TranscriptionResponse
        TranscriptionResponse response = JSON.parseObject(FIXTURE, TranscriptionResponse.class);
        FakeAudioService audioService = new FakeAudioService(response);
        Ai4jTranscriptionAdapter adapter =
                new Ai4jTranscriptionAdapter("https://api.siliconflow.cn/v1", "key", "model-x", audioService);

        AsrTranscriptionPort.AsrResult result = adapter.transcribe("wav".getBytes());

        assertEquals("https://api.siliconflow.cn/v1", audioService.lastBaseUrl);
        assertEquals("key", audioService.lastApiKey);
        assertNotNull(audioService.lastRequest.getFile());
        assertEquals("model-x", audioService.lastRequest.getModel());
        assertEquals("verbose_json", audioService.lastRequest.getResponseFormat());
        assertEquals("model-x", result.model());
        assertEquals(7.68, result.duration());
        assertEquals("zh", result.language());
        assertEquals(1, result.segments().size());
        var segment = result.segments().get(0);
        assertEquals("0", segment.id());
        assertEquals(0.08, segment.start());
        assertEquals(6.8, segment.end());
        assertEquals("欢迎来到知影。", segment.text());
        assertEquals("1", segment.speaker());
    }

    @Test
    void missingDurationOrSegmentsFailsSchemaInvalid() {
        Ai4jTranscriptionAdapter noDuration = new Ai4jTranscriptionAdapter("u", "k", "m",
                new FakeAudioService(JSON.parseObject("{\"text\":\"t\",\"segments\":[]}", TranscriptionResponse.class)));
        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> noDuration.transcribe("x".getBytes()));
        assertEquals("provider_schema_invalid", problem.code());

        Ai4jTranscriptionAdapter noSegments = new Ai4jTranscriptionAdapter("u", "k", "m",
                new FakeAudioService(JSON.parseObject("{\"duration\":1.0,\"text\":\"t\"}", TranscriptionResponse.class)));
        problem = assertThrows(ServiceProblem.class, () -> noSegments.transcribe("x".getBytes()));
        assertEquals("provider_schema_invalid", problem.code());
    }

    @Test
    void segmentMissingStartOrEndFailsSchemaInvalid() {
        TranscriptionResponse response = JSON.parseObject(
                "{\"duration\":2.0,\"segments\":[{\"id\":\"0\",\"end\":1.5,\"text\":\"缺 start\"}]}",
                TranscriptionResponse.class);
        Ai4jTranscriptionAdapter adapter = new Ai4jTranscriptionAdapter("u", "k", "m", new FakeAudioService(response));

        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> adapter.transcribe("x".getBytes()));
        assertEquals("provider_schema_invalid", problem.code());
    }

    @Test
    void provider4xxMapsToRejectedAnd5xxToUnavailable() {
        Ai4jTranscriptionAdapter rejected = new Ai4jTranscriptionAdapter("u", "k", "m",
                new FakeAudioService(new AiClientException(400, "model not supported")));
        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> rejected.transcribe("x".getBytes()));
        assertEquals("asr_provider_rejected", problem.code());
        assertEquals(502, problem.statusCode());
        assertEquals("model not supported", problem.getMessage());

        Ai4jTranscriptionAdapter unavailable = new Ai4jTranscriptionAdapter("u", "k", "m",
                new FakeAudioService(new AiServerErrorException(503, "upstream busy")));
        problem = assertThrows(ServiceProblem.class, () -> unavailable.transcribe("x".getBytes()));
        assertEquals("asr_provider_unavailable", problem.code());
        assertEquals(503, problem.statusCode());
        assertTrue(problem.retryable());
    }

    @Test
    void unconfiguredProviderFailsClosed() {
        Ai4jTranscriptionAdapter adapter = new Ai4jTranscriptionAdapter(
                "https://api.siliconflow.cn/v1", "", "model-x", new FakeAudioService((TranscriptionResponse) null));
        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> adapter.transcribe("x".getBytes()));
        assertEquals("asr_provider_unavailable", problem.code());
        assertTrue(problem.retryable());
    }

    @Test
    void missingSegmentIdFallsBackToGeneratedId() throws Exception {
        TranscriptionResponse response = JSON.parseObject(
                "{\"duration\":2.0,\"segments\":[{\"start\":0.0,\"end\":2.0,\"text\":\"无 id\"}]}",
                TranscriptionResponse.class);
        Ai4jTranscriptionAdapter adapter = new Ai4jTranscriptionAdapter("u", "k", "m", new FakeAudioService(response));
        AsrTranscriptionPort.AsrResult result = adapter.transcribe("x".getBytes());
        assertEquals("seg_0", result.segments().get(0).id());
        assertNull(result.segments().get(0).speaker());
    }

    private static final class FakeAudioService implements IAudioService {
        private final TranscriptionResponse response;
        private final RuntimeException failure;
        private String lastBaseUrl;
        private String lastApiKey;
        private Transcription lastRequest;

        private FakeAudioService(TranscriptionResponse response) {
            this.response = response;
            this.failure = null;
        }

        private FakeAudioService(RuntimeException failure) {
            this.response = null;
            this.failure = failure;
        }

        public TranscriptionResponse transcription(String baseUrl, String apiKey, Transcription transcription) {
            this.lastBaseUrl = baseUrl;
            this.lastApiKey = apiKey;
            this.lastRequest = transcription;
            if (failure != null) {
                throw failure;
            }
            return response;
        }

        public String textToSpeechUrl(String baseUrl, String apiKey, TextToSpeech textToSpeech) { throw new UnsupportedOperationException(); }
        public String textToSpeechUrl(TextToSpeech textToSpeech) { throw new UnsupportedOperationException(); }
        public InputStream textToSpeech(String baseUrl, String apiKey, TextToSpeech textToSpeech) { throw new UnsupportedOperationException(); }
        public InputStream textToSpeech(TextToSpeech textToSpeech) { throw new UnsupportedOperationException(); }
        public TranscriptionResponse transcription(Transcription transcription) { return transcription(null, null, transcription); }
        public TranslationResponse translation(String baseUrl, String apiKey, Translation translation) { throw new UnsupportedOperationException(); }
        public TranslationResponse translation(Translation translation) { throw new UnsupportedOperationException(); }
    }
}
