package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.openai.audio.OpenAiAudioService;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TextToSpeech;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.ai4j.service.IAudioService;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogPort;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderResolver;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.AudioGenerationPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * TTS / 语音克隆通过 ai4j 的 {@code OpenAiAudioService}（OpenAI 兼容 /v1/audio/speech）。
 * response_format 固定 url，渠道回 JSON{url}（宽容提取见 ai4j textToSpeechUrl），
 * 拿到 URL 即转存项目存储。渠道选择与 {@link ImageGenerationAdapter} 同款：
 * ai_model_route 候选按序 failover，每次调用落 provider_call_log。
 */
@Component
public class AudioGenerationAdapter implements AudioGenerationPort {

    private static final Logger log = LoggerFactory.getLogger(AudioGenerationAdapter.class);

    private static final int MAX_FAILOVER_ATTEMPTS = 3;

    private final IAudioService audioService;
    private final StorageService storageService;
    private final ProviderResolver providerResolver;
    private final ProviderCallLogPort callLog;

    @Value("${zhiying.generation.providers.audio.api-key:${ZY_GEN_AUDIO_API_KEY:}}")
    private String apiKey;

    @Value("${zhiying.generation.providers.audio.base-url:${ZY_GEN_AUDIO_BASE_URL:}}")
    private String baseUrl;

    @org.springframework.beans.factory.annotation.Autowired
    public AudioGenerationAdapter(StorageService storageService, ProviderResolver providerResolver,
                                  ProviderCallLogPort callLog) {
        this(storageService, providerResolver, callLog, buildDefaultService());
    }

    /** Test seam: inject a stubbed ai4j service. */
    AudioGenerationAdapter(StorageService storageService, ProviderResolver providerResolver,
                           ProviderCallLogPort callLog, IAudioService audioService) {
        this.storageService = storageService;
        this.providerResolver = providerResolver;
        this.callLog = callLog;
        this.audioService = audioService;
    }

    private static OpenAiAudioService buildDefaultService() {
        Configuration configuration = new Configuration();
        configuration.setOpenAiConfig(new OpenAiConfig());
        return new OpenAiAudioService(configuration);
    }

    @Override
    public boolean isConfigured() {
        // 探测默认 seed 模型的路由（本地 TTS 渠道）；真实合成按请求模型解析。
        try {
            return !resolveCandidates(null, "local-chatterbox").isEmpty() || legacyCredentials() != null;
        } catch (IllegalStateException deadRoute) {
            return false;
        }
    }

    @Override
    public StorageService.StoredFile synthesize(String userId, String projectId, String model, String input,
                                                String voice, String promptAudioUrl) throws Exception {
        return withFailover(userId, model, credentials -> {
            var request = TextToSpeech.builder()
                    .model(model)
                    .input(input)
                    .responseFormat("url");
            if (voice != null && !voice.isBlank()) request.voice(voice);
            if (promptAudioUrl != null && !promptAudioUrl.isBlank()) request.promptAudioUrl(promptAudioUrl);
            String url = audioService.textToSpeechUrl(credentials.baseUrl(), credentials.apiKey(), request.build());
            // 本地网关可能回 127.0.0.1 媒体地址，改写成渠道 host 后转存（与 image 同规则）
            String audioUrl = ImageGenerationAdapter.rewriteLoopbackHost(url, credentials.baseUrl());
            return storageService.storeFromUrl(
                    projectId == null || projectId.isBlank() ? "generated" : projectId, "audio", audioUrl);
        });
    }

    private <T> T withFailover(String userId, String model, ChannelCall<T> call) throws Exception {
        List<ProviderResolver.ResolvedProvider> candidates = resolveCandidates(userId, model);
        if (candidates.isEmpty()) {
            Credentials legacy = legacyCredentials();
            if (legacy == null) throw new IllegalStateException("audio provider is not configured");
            return call.execute(legacy);
        }
        Exception lastError = null;
        ProviderResolver.ResolvedProvider lastCandidate = null;
        int attempts = Math.min(candidates.size(), MAX_FAILOVER_ATTEMPTS);
        for (int i = 0; i < attempts; i++) {
            ProviderResolver.ResolvedProvider candidate = candidates.get(i);
            lastCandidate = candidate;
            Credentials credentials = new Credentials(candidate.baseUrl(), candidate.apiKey());
            long start = System.currentTimeMillis();
            try {
                T result = call.execute(credentials);
                if (callLog != null) {
                    callLog.recordSuccess(model, "audio", "generate",
                            candidate.id(), candidate.channelName(), null, candidate.owner(),
                            System.currentTimeMillis() - start, null);
                }
                return result;
            } catch (Exception exception) {
                lastError = exception;
                log.warn("audio channel [{}] failed (attempt {}/{}): {}",
                        candidate.channelName(), i + 1, attempts, exception.getMessage());
                if (callLog != null) {
                    callLog.recordFailure(model, "audio", "generate",
                            candidate.id(), candidate.channelName(), null, candidate.owner(),
                            exception.getClass().getSimpleName(), exception.getMessage(),
                            System.currentTimeMillis() - start, null);
                }
            }
        }
        if (lastError == null) {
            throw new IllegalStateException("all audio channels exhausted");
        }
        throw ImageGenerationAdapter.attributeOwner(lastError,
                lastCandidate == null ? null : lastCandidate.owner(),
                lastCandidate == null ? null : lastCandidate.channelName());
    }

    private List<ProviderResolver.ResolvedProvider> resolveCandidates(String userId, String model) {
        if (providerResolver == null || model == null || model.isBlank()) return List.of();
        return providerResolver.resolveAllFor(userId, model, "audio", "generate", "audio");
    }

    private Credentials legacyCredentials() {
        if (apiKey != null && !apiKey.isBlank() && baseUrl != null && !baseUrl.isBlank()) {
            return new Credentials(baseUrl, apiKey);
        }
        return null;
    }

    @FunctionalInterface
    private interface ChannelCall<T> {
        T execute(Credentials credentials) throws Exception;
    }

    private record Credentials(String baseUrl, String apiKey) {
    }
}
