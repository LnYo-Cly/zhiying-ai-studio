package io.github.lnyocly.zhiying.trigger.http.generation;

import io.github.lnyocly.zhiying.cases.generation.IAudioCase;
import io.github.lnyocly.zhiying.api.generation.dto.*;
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
 *   POST /api/v1/audio/tts  → TtsResponseDTO (Base64-encoded MP3)
 * </pre>
 */
@RestController
@RequestMapping("/api/v1/audio")
public class AudioController {

    private static final Logger log = LoggerFactory.getLogger(AudioController.class);

    private final IAudioCase audioService;

    public AudioController(IAudioCase audioService) {
        this.audioService = audioService;
    }

    @PostMapping("/tts")
    public ResponseEntity<TtsResponseDTO> tts(@Valid @RequestBody TtsRequestDTO request) {
        if (!audioService.isConfigured()) {
            return ResponseEntity.status(503).build();
        }

        TtsResponseDTO response = audioService.tts(request);
        if (response == null) {
            return ResponseEntity.internalServerError().build();
        }
        return ResponseEntity.ok(response);
    }
}
