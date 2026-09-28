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
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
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
 * ASR 网关适配：渠道经 ProviderResolver 解析（BYOK overlay 生效），真实
 * verbose_json fixture 走 ai4j（fastjson2）反序列化路径 → 映射/校验出域模型；
 * 调用落 provider_call_log；异常按 HTTP status 映到契约错误码，不降级。
 */
class Ai4jTranscriptionAdapterTest {

    /** 硅基流动 XingChenASR-Diarize verbose_json 实测形态（type 字段被 SDK 丢弃、id 为字符串）。 */
    private static final String FIXTURE = """
            {"task":"transcribe","language":"zh","duration":7.68,
             "text":"欢迎来到知影。",
             "segments":[{"type":"transcript.text.segment","id":"0","start":0.08,"end":6.8,
                          "text":"欢迎来到知影。","speaker":"1"}]}
            """;

    private static ProviderResolver.ResolvedProvider platformProvider() {
        return new ProviderResolver.ResolvedProvider(
                "siliconflow-asr", "siliconflow", "https://api.siliconflow.cn/v1",
                "key", "siliconflow-asr", "platform");
    }

    private static Ai4jTranscriptionAdapter adapter(ProviderResolver.ResolvedProvider provider,
                                                    IAudioService audioService, FakeCallLog callLog) {
        return new Ai4jTranscriptionAdapter("model-x",
                new FakeResolver(ProviderResolver.Lookup.ok(provider)), callLog, audioService);
    }

    @Test
    void mapsVerboseJsonFixtureToSegments() throws Exception {
        // 与 SDK 相同的 fastjson2 解析路径：真实响应体 → TranscriptionResponse
        TranscriptionResponse response = JSON.parseObject(FIXTURE, TranscriptionResponse.class);
        FakeAudioService audioService = new FakeAudioService(response);
        FakeCallLog callLog = new FakeCallLog();
        Ai4jTranscriptionAdapter adapter = adapter(platformProvider(), audioService, callLog);

        AsrTranscriptionPort.AsrResult result = adapter.transcribe("u1", "wav".getBytes());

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
        // ai4j Segment 未声明 speaker（@JsonIgnoreProperties 丢弃），diarize 说话人在 SDK 层进不来。
        assertNull(segment.speaker());

        // provider_call_log：modality=audio / operation=transcribe / owner 归属记账
        assertEquals(1, callLog.successes);
        assertEquals("model-x", callLog.lastModel);
        assertEquals("audio", callLog.lastModality);
        assertEquals("transcribe", callLog.lastOperation);
        assertEquals("siliconflow-asr", callLog.lastInstance);
        assertEquals("platform", callLog.lastOwner);
    }

    @Test
    void byokUserCredentialReachesProviderCallAndLog() throws Exception {
        // 用户自带 siliconflow key：resolve(userId) overlay 后凭据直达供应商调用，
        // provider_call_log.owner 记 user:<id>（billing 归属审计）。
        ProviderResolver.ResolvedProvider byok = new ProviderResolver.ResolvedProvider(
                "siliconflow-asr", "siliconflow", "https://api.siliconflow.cn/v1",
                "user-key", "siliconflow-asr", "user:u1");
        FakeAudioService audioService = new FakeAudioService(
                JSON.parseObject(FIXTURE, TranscriptionResponse.class));
        FakeCallLog callLog = new FakeCallLog();

        adapter(byok, audioService, callLog).transcribe("u1", "wav".getBytes());

        assertEquals("user-key", audioService.lastApiKey);
        assertEquals("user:u1", callLog.lastOwner);
    }

    @Test
    void missingDurationOrSegmentsFailsSchemaInvalid() {
        Ai4jTranscriptionAdapter noDuration = adapter(platformProvider(),
                new FakeAudioService(JSON.parseObject("{\"text\":\"t\",\"segments\":[]}", TranscriptionResponse.class)),
                new FakeCallLog());
        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> noDuration.transcribe("u1", "x".getBytes()));
        assertEquals("provider_schema_invalid", problem.code());

        Ai4jTranscriptionAdapter noSegments = adapter(platformProvider(),
                new FakeAudioService(JSON.parseObject("{\"duration\":1.0,\"text\":\"t\"}", TranscriptionResponse.class)),
                new FakeCallLog());
        problem = assertThrows(ServiceProblem.class, () -> noSegments.transcribe("u1", "x".getBytes()));
        assertEquals("provider_schema_invalid", problem.code());
    }

    @Test
    void segmentMissingStartOrEndFailsSchemaInvalid() {
        TranscriptionResponse response = JSON.parseObject(
                "{\"duration\":2.0,\"segments\":[{\"id\":\"0\",\"end\":1.5,\"text\":\"缺 start\"}]}",
                TranscriptionResponse.class);
        Ai4jTranscriptionAdapter adapter = adapter(platformProvider(), new FakeAudioService(response), new FakeCallLog());

        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> adapter.transcribe("u1", "x".getBytes()));
        assertEquals("provider_schema_invalid", problem.code());
    }

    @Test
    void provider4xxMapsToRejectedAnd5xxToUnavailable() {
        FakeCallLog rejectedLog = new FakeCallLog();
        Ai4jTranscriptionAdapter rejected = adapter(platformProvider(),
                new FakeAudioService(new AiClientException(400, "model not supported")), rejectedLog);
        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> rejected.transcribe("u1", "x".getBytes()));
        assertEquals("asr_provider_rejected", problem.code());
        assertEquals(502, problem.statusCode());
        assertEquals("model not supported", problem.getMessage());
        assertEquals(1, rejectedLog.failures);

        Ai4jTranscriptionAdapter unavailable = adapter(platformProvider(),
                new FakeAudioService(new AiServerErrorException(503, "upstream busy")), new FakeCallLog());
        problem = assertThrows(ServiceProblem.class, () -> unavailable.transcribe("u1", "x".getBytes()));
        assertEquals("asr_provider_unavailable", problem.code());
        assertEquals(503, problem.statusCode());
        assertTrue(problem.retryable());
    }

    @Test
    void byokFailureReadsAsUserCredentialProblem() {
        ProviderResolver.ResolvedProvider byok = new ProviderResolver.ResolvedProvider(
                "siliconflow-asr", "siliconflow", "https://api.siliconflow.cn/v1",
                "user-key", "siliconflow-asr", "user:u1");
        Ai4jTranscriptionAdapter adapter = adapter(byok,
                new FakeAudioService(new AiClientException(401, "invalid key")), new FakeCallLog());

        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> adapter.transcribe("u1", "x".getBytes()));
        assertEquals("asr_provider_rejected", problem.code());
        assertTrue(problem.getMessage().startsWith("你的密钥（siliconflow-asr）调用失败："),
                "BYOK 失败应归因用户密钥，实际：" + problem.getMessage());
    }

    @Test
    void unresolvedProviderFailsClosed() {
        // 实例缺失/停用/凭据坏：统一 asr_provider_unavailable，不做 env 兜底
        for (ProviderResolver.Presence presence : new ProviderResolver.Presence[]{
                ProviderResolver.Presence.MISSING,
                ProviderResolver.Presence.DISABLED,
                ProviderResolver.Presence.UNUSABLE}) {
            ProviderResolver.Lookup lookup = switch (presence) {
                case MISSING -> ProviderResolver.Lookup.missing();
                case DISABLED -> ProviderResolver.Lookup.disabled();
                default -> ProviderResolver.Lookup.unusable();
            };
            Ai4jTranscriptionAdapter adapter = new Ai4jTranscriptionAdapter("model-x",
                    new FakeResolver(lookup), new FakeCallLog(),
                    new FakeAudioService((TranscriptionResponse) null));

            ServiceProblem problem = assertThrows(ServiceProblem.class,
                    () -> adapter.transcribe("u1", "x".getBytes()));
            assertEquals("asr_provider_unavailable", problem.code(), "presence=" + presence);
            assertTrue(problem.retryable());
        }
    }

    @Test
    void blankModelFailsUnavailable() {
        Ai4jTranscriptionAdapter adapter = new Ai4jTranscriptionAdapter("",
                new FakeResolver(ProviderResolver.Lookup.ok(platformProvider())), new FakeCallLog(),
                new FakeAudioService((TranscriptionResponse) null));
        ServiceProblem problem = assertThrows(ServiceProblem.class, () -> adapter.transcribe("u1", "x".getBytes()));
        assertEquals("asr_provider_unavailable", problem.code());
    }

    @Test
    void missingSegmentIdFallsBackToGeneratedId() throws Exception {
        TranscriptionResponse response = JSON.parseObject(
                "{\"duration\":2.0,\"segments\":[{\"start\":0.0,\"end\":2.0,\"text\":\"无 id\"}]}",
                TranscriptionResponse.class);
        Ai4jTranscriptionAdapter adapter = adapter(platformProvider(), new FakeAudioService(response), new FakeCallLog());
        AsrTranscriptionPort.AsrResult result = adapter.transcribe("u1", "x".getBytes());
        assertEquals("seg_0", result.segments().get(0).id());
        assertNull(result.segments().get(0).speaker());
    }

    /** 固定返回一个 Lookup 的解析器：BYOK 语义由 ResolvedProvider.owner 承载。 */
    private static final class FakeResolver implements ProviderResolver {
        private final Lookup lookup;

        private FakeResolver(Lookup lookup) {
            this.lookup = lookup;
        }

        public ResolvedProvider resolve(String providerId) {
            return lookup.usableOrNull();
        }

        public Lookup lookup(String providerId) {
            return lookup;
        }

        public Lookup lookup(String providerId, String userId) {
            return lookup;
        }
    }

    private static final class FakeCallLog implements ProviderCallLogPort {
        private int successes;
        private int failures;
        private String lastModel;
        private String lastModality;
        private String lastOperation;
        private String lastInstance;
        private String lastOwner;

        public void recordSuccess(String modelId, String modality, String operation,
                                  String providerInstanceId, String channelName,
                                  String credentialId, String owner, long durationMs, String requestId) {
            successes++;
            lastModel = modelId;
            lastModality = modality;
            lastOperation = operation;
            lastInstance = providerInstanceId;
            lastOwner = owner;
        }

        public void recordFailure(String modelId, String modality, String operation,
                                  String providerInstanceId, String channelName,
                                  String credentialId, String owner, String errorCode, String errorMessage,
                                  long durationMs, String requestId) {
            failures++;
            lastModel = modelId;
            lastModality = modality;
            lastOperation = operation;
            lastInstance = providerInstanceId;
            lastOwner = owner;
        }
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
