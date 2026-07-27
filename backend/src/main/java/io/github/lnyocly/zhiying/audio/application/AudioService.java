package io.github.lnyocly.zhiying.audio.application;

import io.github.lnyocly.ai4j.config.OpenAiConfig;
import io.github.lnyocly.ai4j.platform.openai.audio.OpenAiAudioService;
import io.github.lnyocly.ai4j.platform.openai.audio.entity.TextToSpeech;
import io.github.lnyocly.ai4j.service.Configuration;
import io.github.lnyocly.zhiying.audio.api.TtsRequest;
import io.github.lnyocly.zhiying.audio.api.TtsResponse;
import io.github.lnyocly.zhiying.asset.application.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.util.Base64;

/**
 * Audio generation service backed by ai4j's {@link OpenAiAudioService}.
 *
 * <p>The service reuses the OpenAI-compatible provider (codex.trovebox.online) for both the
 * base URL and API key. The {@link OpenAiAudioService} is constructed lazily on first use so
 * that missing configuration does not break application startup; callers should gate on
 * {@link #isConfigured()} before invoking {@link #tts(TtsRequest)}.</p>
 */
@Service
public class AudioService {

    private static final Logger log = LoggerFactory.getLogger(AudioService.class);

    private final String baseUrl;
    private final String apiKey;
    private final String defaultTtsModel;
    private final OpenAiAudioService audioService;
    private final StorageService storageService;

    public AudioService(
            @Value("${zhiying.audio.base-url:${ZY_LLM_OPENAI_BASE_URL:}}") String baseUrl,
            @Value("${zhiying.audio.api-key:${ZY_LLM_OPENAI_API_KEY:}}") String apiKey,
            @Value("${zhiying.audio.tts-model:tts-1}") String defaultTtsModel,
            StorageService storageService
    ) {
        this.baseUrl = baseUrl;
        this.apiKey = apiKey;
        this.defaultTtsModel = defaultTtsModel;
        this.storageService = storageService;
        // ai4j requires a Configuration with a non-null OpenAiConfig to construct; the actual
        // baseUrl/apiKey are passed per-call, so the config fields can stay empty.
        Configuration config = new Configuration();
        config.setOpenAiConfig(new OpenAiConfig());
        this.audioService = new OpenAiAudioService(config);
    }

    /** True when a usable base URL and API key have been supplied. */
    public boolean isConfigured() {
        return baseUrl != null && !baseUrl.isBlank()
                && apiKey != null && !apiKey.isBlank();
    }

    /**
     * Synthesize speech from text.
     *
     * @param req the TTS request; {@code model}/{@code voice}/{@code speed} fall back to defaults
     * @return a {@link TtsResponse} with Base64-encoded audio, or {@code null} if the provider
     *         returned no audio (the caller maps that to a 502/500)
     */
    public TtsResponse tts(TtsRequest req) {
        String model = (req.model() == null || req.model().isBlank()) ? defaultTtsModel : req.model();
        String voice = (req.voice() == null || req.voice().isBlank()) ? "alloy" : req.voice();
        String format = "mp3";
        double speed = (req.speed() == null) ? 1.0d : req.speed();

        TextToSpeech tts = new TextToSpeech();
        tts.setModel(model);
        tts.setInput(req.text());
        tts.setVoice(voice);
        tts.setResponseFormat(format);
        tts.setSpeed(speed);

        try (InputStream audio = audioService.textToSpeech(baseUrl, apiKey, tts)) {
            if (audio == null) {
                log.warn("TTS returned null stream for model={} voice={}", model, voice);
                return null;
            }
            byte[] bytes = audio.readAllBytes();
            if (bytes.length == 0) {
                log.warn("TTS returned empty audio for model={} voice={}", model, voice);
                return null;
            }
            String audioBase64 = Base64.getEncoder().encodeToString(bytes);
            // Persist to permanent storage so the audio survives page refresh.
            String audioRef = audioBase64;
            try {
                StorageService.StoredFile stored = storageService.storeFromBase64(
                        "audio", "audio", audioBase64, "audio/mpeg");
                audioRef = stored.storageUri();
            } catch (Exception e) {
                log.warn("audio storage failed, returning base64: {}", e.toString());
            }
            return new TtsResponse(audioRef, format, model, voice);
        } catch (Exception e) {
            log.error("TTS failed for model={} voice={}: {}", model, voice, e.toString());
            return null;
        }
    }
}
