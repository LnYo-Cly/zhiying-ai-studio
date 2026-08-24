package io.github.lnyocly.zhiying.infrastructure.film.adapter.repository;

import io.github.lnyocly.zhiying.domain.film.adapter.repository.FilmCompileTaskRepository;
import io.github.lnyocly.zhiying.domain.film.model.FilmCompileStatus;
import io.github.lnyocly.zhiying.domain.film.model.FilmCompileTask;
import io.github.lnyocly.zhiying.infrastructure.film.dao.IFilmCompileTaskDao;
import io.github.lnyocly.zhiying.infrastructure.film.dao.po.FilmCompileTaskPO;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public class JdbcFilmCompileTaskRepository implements FilmCompileTaskRepository {

    private final IFilmCompileTaskDao mapper;

    public JdbcFilmCompileTaskRepository(IFilmCompileTaskDao mapper) {
        this.mapper = mapper;
    }

    @Override
    public FilmCompileTask save(FilmCompileTask task) {
        mapper.upsert(toEntity(task));
        return task;
    }

    @Override
    public Optional<FilmCompileTask> findById(String taskId) {
        return Optional.ofNullable(mapper.findById(taskId)).map(JdbcFilmCompileTaskRepository::toDomain);
    }

    private FilmCompileTaskPO toEntity(FilmCompileTask task) {
        FilmCompileTaskPO entity = new FilmCompileTaskPO();
        entity.setTaskId(task.taskId());
        entity.setProjectId(task.projectId());
        entity.setUserId(task.userId());
        entity.setStatus(task.status().value());
        entity.setErrorCode(task.errorCode());
        entity.setErrorMessage(task.errorMessage());
        entity.setResultVideoUri(task.resultVideoUri());
        entity.setResultAssetId(task.resultAssetId());
        entity.setCreatedAt(task.createdAt());
        entity.setUpdatedAt(task.updatedAt());
        return entity;
    }

    private static FilmCompileTask toDomain(FilmCompileTaskPO entity) {
        return new FilmCompileTask(
                entity.getTaskId(),
                entity.getProjectId(),
                entity.getUserId(),
                parseStatus(entity.getStatus()),
                entity.getErrorCode(),
                entity.getErrorMessage(),
                entity.getResultVideoUri(),
                entity.getResultAssetId(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    private static FilmCompileStatus parseStatus(String wire) {
        for (FilmCompileStatus status : FilmCompileStatus.values()) {
            if (status.value().equalsIgnoreCase(wire)) {
                return status;
            }
        }
        throw new IllegalStateException("unknown film compile task status in database: " + wire);
    }
}
