package io.github.lnyocly.zhiying.trigger.http.music;

import io.github.lnyocly.zhiying.api.music.dto.MusicTaskResponseDTO;
import io.github.lnyocly.zhiying.api.music.dto.SunoMusicRequestDTO;
import io.github.lnyocly.zhiying.cases.music.IMusicCase;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;

@RestController
@RequestMapping("/api/v1/music")
public class MusicController {

    private final IMusicCase music;

    public MusicController(IMusicCase music) {
        this.music = music;
    }

    @PostMapping("/submit")
    public ResponseEntity<MusicTaskResponseDTO> submit(@Valid @RequestBody SunoMusicRequestDTO request) {
        MusicTaskResponseDTO response = music.submit(request);
        return ResponseEntity.accepted()
                .location(URI.create("/api/v1/music/" + response.taskId()))
                .body(response);
    }

    @GetMapping("/{taskId}")
    public MusicTaskResponseDTO get(@PathVariable String taskId) {
        return music.get(taskId);
    }
}
