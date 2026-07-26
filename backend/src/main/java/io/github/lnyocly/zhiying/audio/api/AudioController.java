package io.github.lnyocly.zhiying.audio.api;

import io.github.lnyocly.zhiying.audio.application.AudioService;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST endpoints for audio synthesis.
 *
 * <pre>
 *   POST /api/v1/audio/tts  → TtsResponse (Base64-encoded MP3)
 * </pre>
 */
@RestController
@RequestMapping("/api/v1/audio")
public class AudioController {

    private static final Logger log = LoggerFactory.getLogger(AudioController.class);

    private final AudioService audioService;

    public AudioController(AudioService audioService) {
        this.audioService = audioService;
    }

    @PostMapping("/tts")
    public ResponseEntity<TtsResponse> tts(@Valid @RequestBody TtsRequest request) {
        if (!audioService.isConfigured()) {
            return ResponseEntity.status(503).build();
        }

        TtsResponse response = audioService.tts(request);
        if (response == null) {
            return ResponseEntity.internalServerError().build();
        }
        return ResponseEntity.ok(response);
    }
}
