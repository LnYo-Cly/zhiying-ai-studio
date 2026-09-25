package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.exception.AiHttpException;
import io.github.lnyocly.ai4j.platform.openai.audio.OpenAiAudioService;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.Segment;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.Transcription;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TranscriptionResponse;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.ai4j.service.IAudioService;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AsrTranscriptionPort;
import io.github.lnyocly.zhiying.domain.library.model.entity.TranscriptSegment;
import io.github.lnyocly.zhiying.types.error.ServiceProblem;
import okhttp3.OkHttpClient;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * ASR 转写经 ai4j 的 {@code OpenAiAudioService.transcription}（OpenAI 兼容
 * /audio/transcriptions multipart）。ai4j 接线要点（契约 transcription-v1 §3）：
 * responseFormat 必须显式 verbose_json 否则只回纯文本；env BASE_URL 带 /v1，
 * 故 transcriptionUrl 设相对路径 "audio/transcriptions" 防拼出 /v1/v1；
 * Transcription.file 是 java.io.File，音轨字节先落临时文件、finally 删。
 * 不降级：缺 key / 供应商 4xx·5xx / schema 缺项都映射契约错误码直接抛。
 */
@Component
public class Ai4jTranscriptionAdapter implements AsrTranscriptionPort {

    /** 契约 transcription-v1：POST 同步执行超时 120s。 */
    private static final long CALL_TIMEOUT_SECONDS = 120;
    private static final String RESPONSE_FORMAT = "verbose_json";

    private final String baseUrl;
    private final String apiKey;
    private final String model;
    private final IAudioService audioService;

    @org.springframework.beans.factory.annotation.Autowired
    public Ai4jTranscriptionAdapter(
            @Value("${zhiying.asr.base-url:${ZY_ASR_SILICONFLOW_BASE_URL:}}") String baseUrl,
            @Value("${zhiying.asr.api-key:${ZY_ASR_SILICONFLOW_API_KEY:}}") String apiKey,
            @Value("${zhiying.asr.model:${ZY_ASR_SILICONFLOW_MODEL:}}") String model
    ) {
        this(baseUrl, apiKey, model, defaultService());
    }

    /** Test seam: inject a stubbed ai4j service. */
    Ai4jTranscriptionAdapter(String baseUrl, String apiKey, String model, IAudioService audioService) {
        this.baseUrl = baseUrl;
        this.apiKey = apiKey;
        this.model = model;
        this.audioService = audioService;
    }

    private static OpenAiAudioService defaultService() {
        Configuration config = new Configuration();
        OpenAiConfig openAiConfig = new OpenAiConfig();
        openAiConfig.setTranscriptionUrl("audio/transcriptions");
        config.setOpenAiConfig(openAiConfig);
        config.setOkHttpClient(new OkHttpClient.Builder()
                .callTimeout(Duration.ofSeconds(CALL_TIMEOUT_SECONDS))
                .build());
        return new OpenAiAudioService(config);
    }

    @Override
    public boolean isConfigured() {
        return baseUrl != null && !baseUrl.isBlank()
                && apiKey != null && !apiKey.isBlank()
                && model != null && !model.isBlank();
    }

    @Override
    public AsrResult transcribe(byte[] audioBytes) throws Exception {
        if (!isConfigured()) {
            throw new ServiceProblem(503, "asr_provider_unavailable", "ASR provider 未配置", true);
        }
        if (audioBytes == null || audioBytes.length == 0) {
            throw new ServiceProblem(502, "provider_schema_invalid", "待转写音轨为空", false);
        }
        Path tempFile = Files.createTempFile("asr-", ".wav");
        try {
            Files.write(tempFile, audioBytes);
            Transcription request = Transcription.builder()
                    .file(tempFile.toFile())
                    .model(model)
                    .responseFormat(RESPONSE_FORMAT)
                    .build();
            TranscriptionResponse response = call(request);
            return toResult(response);
        } finally {
            Files.deleteIfExists(tempFile);
        }
    }

    private TranscriptionResponse call(Transcription request) {
        try {
            return audioService.transcription(baseUrl, apiKey, request);
        } catch (AiHttpException exception) {
            throw mapProviderFailure(exception);
        } catch (Exception exception) {
            // IO / 序列化 / 未声明异常：供应商不可用族，不猜不降级
            throw new ServiceProblem(503, "asr_provider_unavailable",
                    "ASR provider 不可用：" + safeMessage(exception), true);
        }
    }

    /** ai4j HTTP 异常按契约映射：4xx→asr_provider_rejected（message 透传），其余→unavailable。 */
    private static ServiceProblem mapProviderFailure(AiHttpException exception) {
        int status = exception.getStatusCode();
        String message = safeMessage(exception);
        if (status >= 400 && status < 500) {
            return new ServiceProblem(502, "asr_provider_rejected", message, false);
        }
        return new ServiceProblem(503, "asr_provider_unavailable",
                message == null || message.isBlank() ? "ASR provider 不可用" : message, true);
    }

    /** 契约：缺 duration 或 segments → provider_schema_invalid；段缺 start/end 同。不猜不降级。 */
    private AsrResult toResult(TranscriptionResponse response) {
        if (response == null || response.getDuration() == null || response.getSegments() == null) {
            throw new ServiceProblem(502, "provider_schema_invalid",
                    "ASR provider 响应缺 duration 或 segments", false);
        }
        List<TranscriptSegment> segments = new ArrayList<>();
        List<Segment> raw = response.getSegments();
        for (int i = 0; i < raw.size(); i++) {
            Segment segment = raw.get(i);
            if (segment == null || segment.getStart() == null || segment.getEnd() == null) {
                throw new ServiceProblem(502, "provider_schema_invalid",
                        "ASR provider 返回的段缺 start/end", false);
            }
            String id = segment.getId() == null ? "seg_" + i : String.valueOf(segment.getId());
            segments.add(new TranscriptSegment(
                    id,
                    segment.getStart(),
                    segment.getEnd(),
                    segment.getText() == null ? "" : segment.getText(),
                    segment.getSpeaker()));
        }
        return new AsrResult(model, response.getDuration(), response.getLanguage(), segments);
    }

    private static String safeMessage(Throwable throwable) {
        String message = throwable.getMessage();
        return message == null ? throwable.getClass().getSimpleName() : message;
    }
}
