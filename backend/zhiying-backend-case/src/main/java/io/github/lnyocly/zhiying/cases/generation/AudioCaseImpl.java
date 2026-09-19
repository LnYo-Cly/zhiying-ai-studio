package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.TtsRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.TtsResponseDTO;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.TextToSpeechPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.Base64;

@Service
public class AudioCaseImpl implements IAudioCase {
    private static final Logger log = LoggerFactory.getLogger(AudioCaseImpl.class);

    private final String defaultTtsModel;
    private final TextToSpeechPort speech;
    private final StorageService storageService;
    private final CurrentUserPort currentUser;

    public AudioCaseImpl(
            @Value("${zhiying.audio.tts-model:tts-1}") String defaultTtsModel,
            TextToSpeechPort speech,
            StorageService storageService,
            CurrentUserPort currentUser
    ) {
        this.defaultTtsModel = defaultTtsModel;
        this.speech = speech;
        this.storageService = storageService;
        this.currentUser = currentUser;
    }

    public boolean isConfigured() {
        return speech.isConfigured();
    }

    public TtsResponseDTO tts(TtsRequestDTO request) {
        String model = blankTo(request.model(), defaultTtsModel);
        String voice = blankTo(request.voice(), "alloy");
        String format = "mp3";
        double speed = request.speed() == null ? 1.0d : request.speed();
        try {
            TextToSpeechPort.SpeechAudio audio = speech.synthesize(currentUser.userId(), model, request.text(), voice, format, speed);
            if (audio == null || audio.content() == null || audio.content().length == 0) {
                log.warn("TTS returned empty audio for model={} voice={}", model, voice);
                return null;
            }
            String audioBase64 = Base64.getEncoder().encodeToString(audio.content());
            String audioRef = audioBase64;
            try {
                StorageService.StoredFile stored = storageService.storeFromBase64(
                        "audio", "audio", audioBase64,
                        audio.contentType() == null ? "audio/mpeg" : audio.contentType());
                audioRef = stored.storageUri();
            } catch (Exception exception) {
                log.warn("audio storage failed, returning base64: {}", exception.toString());
            }
            return new TtsResponseDTO(audioRef, format, model, voice);
        } catch (Exception exception) {
            log.error("TTS failed for model={} voice={}: {}", model, voice, exception.toString());
            return null;
        }
    }

    private static String blankTo(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
