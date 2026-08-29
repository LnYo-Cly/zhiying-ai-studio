package io.github.lnyocly.zhiying.trigger.http.film;

import io.github.lnyocly.zhiying.api.film.dto.FilmCompileRequestDTO;
import io.github.lnyocly.zhiying.api.film.dto.FilmCompileStatusResponseDTO;
import io.github.lnyocly.zhiying.cases.film.IFilmCompileCase;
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
@RequestMapping("/api/v1/film/compile")
public class FilmCompileController {

    private final IFilmCompileCase filmCompile;

    public FilmCompileController(IFilmCompileCase filmCompile) {
        this.filmCompile = filmCompile;
    }

    @PostMapping
    public ResponseEntity<FilmCompileStatusResponseDTO> create(
            @Valid @RequestBody FilmCompileRequestDTO request
    ) {
        FilmCompileStatusResponseDTO response = filmCompile.create(request);
        return ResponseEntity.accepted()
                .location(URI.create("/api/v1/film/compile/" + response.taskId()))
                .body(response);
    }

    @GetMapping("/{taskId}")
    public FilmCompileStatusResponseDTO get(@PathVariable String taskId) {
        return filmCompile.get(taskId);
    }
}
