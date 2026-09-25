package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.exception.AiHttpException;
import io.github.lnyocly.ai4j.platform.openai.audio.OpenAiAudioService;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.Segment;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.Transcription;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TranscriptionResponse;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.ai4j.service.IAudioService;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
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
 * /audio/transcriptions multipart）。渠道是 ai_provider 实例
 * {@code siliconflow-asr}（V57 登记；platform=siliconflow、openai 系协议），
 * baseUrl/apiKey 每次调用经 {@link ProviderResolver} 解析——用户自带
 * siliconflow 凭据时按 BYOK 叠加，调用结果落 provider_call_log。
 * ai4j 接线要点（契约 transcription-v1 §3）：responseFormat 必须显式
 * verbose_json；渠道 base_url 带 /v1，故 transcriptionUrl 设相对路径
 * "audio/transcriptions" 防拼出 /v1/v1；Transcription.file 是 java.io.File，
 * 音轨字节先落临时文件、finally 删。不降级：实例缺失/停用/凭据不可用、
 * 供应商 4xx·5xx、schema 缺项都映射契约错误码直接抛。
 */
@Component
public class Ai4jTranscriptionAdapter implements AsrTranscriptionPort {

    /** 契约 transcription-v1：POST 同步执行超时 120s。 */
    private static final long CALL_TIMEOUT_SECONDS = 120;
    private static final String RESPONSE_FORMAT = "verbose_json";
    /** V57 登记的 ASR 渠道实例（ai_provider_instance.id）。 */
    private static final String PROVIDER_INSTANCE = "siliconflow-asr";
    /** provider_call_log 观测维度（日志表无枚举约束，按真实语义记录）。 */
    private static final String LOG_MODALITY = "audio";
    private static final String LOG_OPERATION = "transcribe";

    private final String model;
    private final ProviderResolver providerResolver;
    private final ProviderCallLogPort callLog;
    private final IAudioService audioService;

    @org.springframework.beans.factory.annotation.Autowired
    public Ai4jTranscriptionAdapter(
            @Value("${zhiying.asr.model:${ZY_ASR_SILICONFLOW_MODEL:}}") String model,
            ProviderResolver providerResolver,
            ProviderCallLogPort callLog
    ) {
        this(model, providerResolver, callLog, defaultService());
    }

    /** Test seam: inject a stubbed resolver / call log / ai4j service. */
    Ai4jTranscriptionAdapter(String model, ProviderResolver providerResolver,
                             ProviderCallLogPort callLog, IAudioService audioService) {
        this.model = model;
        this.providerResolver = providerResolver;
        this.callLog = callLog;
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
        if (model == null || model.isBlank()) {
            return false;
        }
        try {
            return providerResolver.lookup(PROVIDER_INSTANCE).usableOrNull() != null;
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    @Override
    public AsrResult transcribe(String userId, byte[] audioBytes) throws Exception {
        ProviderResolver.ResolvedProvider provider = resolve(userId);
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
            TranscriptionResponse response = call(provider, request);
            return toResult(response);
        } finally {
            Files.deleteIfExists(tempFile);
        }
    }

    /**
     * 每次调用解析渠道：BYOK 凭据（platform=siliconflow）优先于平台实例凭据。
     * 解析不到 = asr_provider_unavailable（缺失/停用/凭据坏如实上抛，不做 env 兜底）。
     */
    private ProviderResolver.ResolvedProvider resolve(String userId) {
        ProviderResolver.Lookup lookup = providerResolver.lookup(PROVIDER_INSTANCE, userId);
        ProviderResolver.ResolvedProvider provider = lookup.usableOrNull();
        if (provider == null) {
            throw unavailable(lookup.presence());
        }
        if (model == null || model.isBlank()) {
            throw new ServiceProblem(503, "asr_provider_unavailable", "ASR model 未配置", true);
        }
        return provider;
    }

    private static ServiceProblem unavailable(ProviderResolver.Presence presence) {
        String reason = switch (presence) {
            case MISSING -> "provider 实例未登记（ai_provider_instance " + PROVIDER_INSTANCE + "）";
            case DISABLED -> "provider 实例已停用";
            case UNUSABLE -> "provider 凭据不可用";
            case OK -> "provider 不可用";
        };
        return new ServiceProblem(503, "asr_provider_unavailable", "ASR " + reason, true);
    }

    private TranscriptionResponse call(ProviderResolver.ResolvedProvider provider, Transcription request) {
        long start = System.currentTimeMillis();
        try {
            TranscriptionResponse response = audioService.transcription(
                    provider.baseUrl(), provider.apiKey(), request);
            recordSuccess(provider, System.currentTimeMillis() - start);
            return response;
        } catch (AiHttpException exception) {
            recordFailure(provider, exception, System.currentTimeMillis() - start);
            throw mapProviderFailure(exception, provider);
        } catch (Exception exception) {
            // IO / 序列化 / 未声明异常：供应商不可用族，不猜不降级
            recordFailure(provider, exception, System.currentTimeMillis() - start);
            throw new ServiceProblem(503, "asr_provider_unavailable",
                    "ASR provider 不可用：" + attributeOwner(provider, safeMessage(exception)), true);
        }
    }

    /** ai4j HTTP 异常按契约映射：4xx→asr_provider_rejected（message 透传），其余→unavailable。 */
    private static ServiceProblem mapProviderFailure(AiHttpException exception,
                                                     ProviderResolver.ResolvedProvider provider) {
        int status = exception.getStatusCode();
        String message = attributeOwner(provider, safeMessage(exception));
        if (status >= 400 && status < 500) {
            return new ServiceProblem(502, "asr_provider_rejected", message, false);
        }
        return new ServiceProblem(503, "asr_provider_unavailable",
                message == null || message.isBlank() ? "ASR provider 不可用" : message, true);
    }

    /** BYOK 失败读作“用户自带密钥的问题”，与 image/audio 适配器同一归因口径。 */
    private static String attributeOwner(ProviderResolver.ResolvedProvider provider, String message) {
        if (provider.owner() != null && provider.owner().startsWith("user:")) {
            return "你的密钥（" + provider.channelName() + "）调用失败：" + message;
        }
        return message;
    }

    private void recordSuccess(ProviderResolver.ResolvedProvider provider, long durationMs) {
        if (callLog != null) {
            callLog.recordSuccess(model, LOG_MODALITY, LOG_OPERATION,
                    provider.id(), provider.channelName(), null, provider.owner(), durationMs, null);
        }
    }

    private void recordFailure(ProviderResolver.ResolvedProvider provider, Exception exception,
                               long durationMs) {
        if (callLog != null) {
            callLog.recordFailure(model, LOG_MODALITY, LOG_OPERATION,
                    provider.id(), provider.channelName(), null, provider.owner(),
                    exception.getClass().getSimpleName(), exception.getMessage(), durationMs, null);
        }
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
