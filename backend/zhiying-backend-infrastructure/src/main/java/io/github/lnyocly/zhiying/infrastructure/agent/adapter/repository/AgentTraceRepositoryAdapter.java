package io.github.lnyocly.zhiying.infrastructure.agent.adapter.repository;

import io.github.lnyocly.zhiying.domain.agent.adapter.repository.AgentTraceRepository;
import io.github.lnyocly.zhiying.infrastructure.agent.dao.IAgentTraceSpanDao;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Repository
public class AgentTraceRepositoryAdapter implements AgentTraceRepository {

    private final IAgentTraceSpanDao dao;

    public AgentTraceRepositoryAdapter(IAgentTraceSpanDao dao) {
        this.dao = dao;
    }

    @Override
    public List<Map<String, Object>> listRoots(String userId, String sessionId, String runId, String status,
                                               boolean errorOnly, Instant from, Instant to, int offset, int limit) {
        return dao.listRoots(userId, sessionId, runId, status, errorOnly,
                from == null ? null : from.toEpochMilli(),
                to == null ? null : to.toEpochMilli(),
                offset, limit);
    }

    @Override
    public long countRoots(String userId, String sessionId, String runId, String status,
                           boolean errorOnly, Instant from, Instant to) {
        return dao.countRoots(userId, sessionId, runId, status, errorOnly,
                from == null ? null : from.toEpochMilli(),
                to == null ? null : to.toEpochMilli());
    }

    @Override
    public List<Map<String, Object>> findByTraceId(String traceId) {
        return dao.findByTraceId(traceId);
    }

    @Override
    public Map<String, Object> summarize(Instant from, Instant to) {
        long toMs = to == null ? System.currentTimeMillis() : to.toEpochMilli();
        long fromMs = from == null ? 0 : from.toEpochMilli();
        return dao.summarizeRoots(fromMs, toMs);
    }
}
