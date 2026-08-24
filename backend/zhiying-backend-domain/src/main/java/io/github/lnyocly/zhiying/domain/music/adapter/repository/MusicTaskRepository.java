package io.github.lnyocly.zhiying.domain.music.adapter.repository;

import io.github.lnyocly.zhiying.domain.music.model.MusicTask;

import java.util.Optional;

public interface MusicTaskRepository {

    MusicTask save(MusicTask task);

    Optional<MusicTask> findById(String taskId);
}
