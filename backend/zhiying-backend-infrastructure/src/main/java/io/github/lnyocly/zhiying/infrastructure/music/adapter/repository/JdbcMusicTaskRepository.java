package io.github.lnyocly.zhiying.infrastructure.music.adapter.repository;

import io.github.lnyocly.zhiying.domain.music.adapter.repository.MusicTaskRepository;
import io.github.lnyocly.zhiying.domain.music.model.MusicTask;
import io.github.lnyocly.zhiying.domain.music.model.MusicTaskStatus;
import io.github.lnyocly.zhiying.infrastructure.music.dao.IMusicTaskDao;
import io.github.lnyocly.zhiying.infrastructure.music.dao.po.MusicTaskPO;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public class JdbcMusicTaskRepository implements MusicTaskRepository {

    private final IMusicTaskDao mapper;

    public JdbcMusicTaskRepository(IMusicTaskDao mapper) {
        this.mapper = mapper;
    }

    @Override
    public MusicTask save(MusicTask task) {
        mapper.upsert(toEntity(task));
        return task;
    }

    @Override
    public Optional<MusicTask> findById(String taskId) {
        return Optional.ofNullable(mapper.findById(taskId)).map(JdbcMusicTaskRepository::toDomain);
    }

    private static MusicTaskPO toEntity(MusicTask task) {
        MusicTaskPO entity = new MusicTaskPO();
        entity.setTaskId(task.taskId());
        entity.setProjectId(task.projectId());
        entity.setUserId(task.userId());
        entity.setProviderTaskId(task.providerTaskId());
        entity.setStatus(task.status().value());
        entity.setErrorCode(task.errorCode());
        entity.setErrorMessage(task.errorMessage());
        entity.setResultAudioUri(task.resultAudioUri());
        entity.setAssetId(task.assetId());
        entity.setCreatedAt(task.createdAt());
        entity.setUpdatedAt(task.updatedAt());
        return entity;
    }

    private static MusicTask toDomain(MusicTaskPO entity) {
        return new MusicTask(
                entity.getTaskId(),
                entity.getProjectId(),
                entity.getUserId(),
                entity.getProviderTaskId(),
                parseStatus(entity.getStatus()),
                entity.getErrorCode(),
                entity.getErrorMessage(),
                entity.getResultAudioUri(),
                entity.getAssetId(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }

    private static MusicTaskStatus parseStatus(String wire) {
        for (MusicTaskStatus status : MusicTaskStatus.values()) {
            if (status.value().equalsIgnoreCase(wire)) {
                return status;
            }
        }
        throw new IllegalStateException("unknown music task status in database: " + wire);
    }
}
