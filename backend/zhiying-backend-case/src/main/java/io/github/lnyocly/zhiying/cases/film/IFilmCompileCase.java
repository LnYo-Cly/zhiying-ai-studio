package io.github.lnyocly.zhiying.cases.film;

import io.github.lnyocly.zhiying.api.film.dto.FilmCompileRequestDTO;
import io.github.lnyocly.zhiying.api.film.dto.FilmCompileStatusResponseDTO;

public interface IFilmCompileCase {

    FilmCompileStatusResponseDTO create(FilmCompileRequestDTO request);

    FilmCompileStatusResponseDTO get(String taskId);
}
