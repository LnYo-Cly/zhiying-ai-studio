package io.github.lnyocly.zhiying.generation.persistence;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.generation.domain.GenerationCandidate;
import io.github.lnyocly.zhiying.generation.domain.GenerationError;
import io.github.lnyocly.zhiying.generation.domain.GenerationTask;
import io.github.lnyocly.zhiying.generation.domain.GenerationTaskStatus;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * PostgreSQL-backed tasks. Beyond surviving restarts, this makes generation share the caller's
 * transaction: the in-memory adapter could not roll back, so a failed agent turn left an
 * orphaned task behind.
 */
@Repository
public class JdbcGenerationTaskRepository implements GenerationTaskRepository {

    private final GenerationTaskMapper mapper;
    private final ObjectMapper objectMapper;

    public JdbcGenerationTaskRepository(GenerationTaskMapper mapper, ObjectMapper objectMapper) {
        this.mapper = mapper;
        this.objectMapper = objectMapper;
    }

    @Override
    public GenerationTask save(GenerationTask task) {
        mapper.upsert(toEntity(task));
        return task;
    }

    @Override
    public Optional<GenerationTask> findById(String taskId) {
        return Optional.ofNullable(mapper.findById(taskId)).map(this::toDomain);
    }

    @Override
    public Optional<GenerationTask> findByIdempotency(String projectId, String idempotencyKey) {
        return Optional.ofNullable(mapper.findByIdempotency(projectId, idempotencyKey)).map(this::toDomain);
    }

    /** Tasks the poller should advance. */
    public List<GenerationTask> findPending(int limit) {
        return mapper.findPending(limit).stream().map(this::toDomain).toList();
    }

    @Override
    public void cancel(String taskId) {
        mapper.cancel(taskId, java.time.Instant.now());
    }

    private GenerationTaskEntity toEntity(GenerationTask task) {
        GenerationTaskEntity entity = new GenerationTaskEntity();
        entity.setTaskId(task.taskId());
        entity.setProjectId(task.projectId());
        entity.setShotId(task.shotId());
        entity.setIdempotencyKey(task.idempotencyKey());
        entity.setRequestFingerprint(task.requestFingerprint());
        entity.setRequestPayloadJson(task.requestPayloadJson() == null ? "{}" : task.requestPayloadJson());
        entity.setModel(task.model());
        // The status check constraint stores wire values ("queued"), not enum names.
        entity.setStatus(task.status().value());
        entity.setCandidateCount(task.candidateCount());
        entity.setProviderTaskId(task.providerTaskId());
        entity.setCandidatesJson(writeJson(task.candidates() == null ? List.of() : task.candidates(), "[]"));
        entity.setErrorJson(task.error() == null ? null : writeJson(task.error(), null));
        entity.setCreatedAt(task.createdAt());
        entity.setUpdatedAt(task.updatedAt());
        entity.setCompletedAt(task.completedAt());
        return entity;
    }

    private GenerationTask toDomain(GenerationTaskEntity entity) {
        return new GenerationTask(
                entity.getTaskId(),
                entity.getProjectId(),
                entity.getShotId(),
                entity.getModel(),
                entity.getCandidateCount(),
                entity.getIdempotencyKey(),
                entity.getRequestFingerprint(),
                entity.getRequestPayloadJson(),
                parseStatus(entity.getStatus()),
                entity.getProviderTaskId(),
                readCandidates(entity.getCandidatesJson()),
                readError(entity.getErrorJson()),
                entity.getCreatedAt(),
                entity.getUpdatedAt(),
                entity.getCompletedAt()
        );
    }

    private static GenerationTaskStatus parseStatus(String wire) {
        for (GenerationTaskStatus status : GenerationTaskStatus.values()) {
            if (status.value().equalsIgnoreCase(wire)) {
                return status;
            }
        }
        throw new IllegalStateException("unknown generation task status in database: " + wire);
    }

    private List<GenerationCandidate> readCandidates(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<List<GenerationCandidate>>() {
            });
        } catch (Exception ex) {
            throw new IllegalStateException("cannot read generation candidates", ex);
        }
    }

    private GenerationError readError(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return objectMapper.readValue(json, GenerationError.class);
        } catch (Exception ex) {
            throw new IllegalStateException("cannot read generation error", ex);
        }
    }

    private String writeJson(Object value, String fallback) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            if (fallback != null) return fallback;
            throw new IllegalStateException("cannot write generation json", ex);
        }
    }
}
