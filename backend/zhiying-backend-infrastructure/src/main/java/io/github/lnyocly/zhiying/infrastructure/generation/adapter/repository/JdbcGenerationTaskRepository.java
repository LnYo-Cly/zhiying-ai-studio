package io.github.lnyocly.zhiying.infrastructure.generation.adapter.repository;

import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.infrastructure.generation.dao.IGenerationTaskDao;
import io.github.lnyocly.zhiying.infrastructure.generation.dao.po.GenerationTaskPO;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationCandidate;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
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

    private final IGenerationTaskDao mapper;
    private final ObjectMapper objectMapper;

    public JdbcGenerationTaskRepository(IGenerationTaskDao mapper, ObjectMapper objectMapper) {
        this.mapper = mapper;
        this.objectMapper = objectMapper;
    }

    @Override
    public GenerationTask save(GenerationTask task) {
        // upsert 带终态守卫：返回 0 表示并发终态抢先落库，回读真实存储行给调用方。
        if (mapper.upsert(toEntity(task)) == 0) {
            return findById(task.taskId()).orElse(task);
        }
        return task;
    }

    @Override
    public boolean insertIfAbsent(GenerationTask task) {
        return mapper.insertIfAbsent(toEntity(task)) > 0;
    }

    @Override
    public Optional<GenerationTask> findById(String taskId) {
        return Optional.ofNullable(mapper.findById(taskId)).map(this::toDomain);
    }

    @Override
    public Optional<GenerationTask> findByIdempotency(String projectId, String idempotencyKey) {
        return Optional.ofNullable(mapper.findByIdempotency(projectId, idempotencyKey)).map(this::toDomain);
    }

    /** W4b 产物复用入口:同 project+user 内指纹命中的最近成功行。 */
    @Override
    public Optional<GenerationTask> findReusable(String projectId, String ownerUserId, String reuseFingerprint) {
        if (ownerUserId == null || reuseFingerprint == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(mapper.findReusable(projectId, ownerUserId, reuseFingerprint)).map(this::toDomain);
    }

    /** Tasks the poller should advance. */
    public List<GenerationTask> findPending(int limit) {
        return mapper.findPending(limit).stream().map(this::toDomain).toList();
    }

    /** 死信判定看持久化 error.code，不看当期 attempt_count 配置。 */
    @Override
    public List<GenerationTask> listRetryExhausted(int limit) {
        return mapper.listRetryExhausted(limit).stream().map(this::toDomain).toList();
    }

    @Override
    public List<GenerationTask> listRecent(int limit) {
        return mapper.listRecent(limit).stream().map(this::toDomain).toList();
    }

    @Override
    public List<GenerationTask> listAdmin(int offset, int limit, String projectId, String status, String origin) {
        return mapper.listAdmin(offset, limit, projectId, status, origin).stream().map(this::toDomain).toList();
    }

    @Override
    public long countAdmin(String projectId, String status, String origin) {
        return mapper.countAdmin(projectId, status, origin);
    }

    @Override
    public List<GenerationTask> listByIntentNeedle(String projectId, String needle, int limit) {
        return mapper.listByIntentNeedle(projectId, needle, limit).stream().map(this::toDomain).toList();
    }

    @Override
    public List<GenerationTask> listEpisodeShots(String projectId, int limit) {
        return mapper.listEpisodeShots(projectId, limit).stream().map(this::toDomain).toList();
    }

    @Override
    public void cancel(String taskId) {
        mapper.cancel(taskId, java.time.Instant.now());
    }

    @Override
    public List<GenerationTask> listByProject(String projectId, int limit) {
        return mapper.listByProject(projectId, Math.max(1, limit)).stream().map(this::toDomain).toList();
    }

    private GenerationTaskPO toEntity(GenerationTask task) {
        GenerationTaskPO entity = new GenerationTaskPO();
        entity.setTaskId(task.taskId());
        entity.setProjectId(task.projectId());
        entity.setShotId(task.shotId());
        entity.setIdempotencyKey(task.idempotencyKey());
        entity.setRequestFingerprint(task.requestFingerprint());
        entity.setReuseFingerprint(task.reuseFingerprint());
        entity.setRequestPayloadJson(task.requestPayloadJson() == null ? "{}" : task.requestPayloadJson());
        entity.setOwnerUserId(task.ownerUserId());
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
        entity.setAttemptCount(task.attemptCount());
        entity.setNextAttemptAt(task.nextAttemptAt());
        return entity;
    }

    private GenerationTask toDomain(GenerationTaskPO entity) {
        return new GenerationTask(
                entity.getTaskId(),
                entity.getProjectId(),
                entity.getShotId(),
                entity.getModel(),
                entity.getCandidateCount(),
                entity.getIdempotencyKey(),
                entity.getRequestFingerprint(),
                entity.getReuseFingerprint(),
                entity.getRequestPayloadJson(),
                entity.getOwnerUserId(),
                parseStatus(entity.getStatus()),
                entity.getProviderTaskId(),
                readCandidates(entity.getCandidatesJson()),
                readError(entity.getErrorJson()),
                entity.getCreatedAt(),
                entity.getUpdatedAt(),
                entity.getCompletedAt(),
                entity.getAttemptCount(),
                entity.getNextAttemptAt()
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
