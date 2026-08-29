package io.github.lnyocly.zhiying.domain.film.adapter.repository;

import io.github.lnyocly.zhiying.domain.film.model.FilmCompileTask;

import java.util.Optional;

public interface FilmCompileTaskRepository {

    FilmCompileTask save(FilmCompileTask task);

    Optional<FilmCompileTask> findById(String taskId);
}
