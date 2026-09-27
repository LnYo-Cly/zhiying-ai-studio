package io.github.lnyocly.zhiying.infrastructure.generation.gateway;

import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.openai.audio.OpenAiAudioService;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TextToSpeech;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.TextToSpeechPort;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.InputStream;

@Component
public class Ai4jTextToSpeechAdapter implements TextToSpeechPort {
    private final String baseUrl;
    private final String apiKey;
    private final OpenAiAudioService audioService;

    public Ai4jTextToSpeechAdapter(
            // 渠道收口后 /audio/tts 只打本地 TTS（ChatterBox，V36 的 local-tts 渠道）；
            // 不再回落 ZY_LLM_OPENAI_*——那是文本 LLM 的配置面，不能顺带开通外部 TTS。
            @Value("${zhiying.audio.base-url:${ZY_AUDIO_BASE_URL:http://127.0.0.1:8879/}}") String baseUrl,
            @Value("${zhiying.audio.api-key:${ZY_AUDIO_API_KEY:local}}") String apiKey
    ) {
        this.baseUrl = baseUrl;
        this.apiKey = apiKey;
        Configuration config = new Configuration();
        config.setOpenAiConfig(new OpenAiConfig());
        this.audioService = new OpenAiAudioService(config);
    }

    @Override
    public boolean isConfigured() {
        return baseUrl != null && !baseUrl.isBlank() && apiKey != null && !apiKey.isBlank();
    }

    @Override
    public SpeechAudio synthesize(String userId, String model, String text, String voice, String format, double speed)
            throws Exception {
        TextToSpeech request = new TextToSpeech();
        request.setModel(model);
        request.setInput(text);
        request.setVoice(voice);
        request.setResponseFormat(format);
        request.setSpeed(speed);
        try (InputStream audio = audioService.textToSpeech(baseUrl, apiKey, request)) {
            return audio == null ? null : new SpeechAudio(audio.readAllBytes(), "audio/mpeg");
        }
    }
}
