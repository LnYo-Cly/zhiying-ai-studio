package io.github.lnyocly.zhiying.infrastructure.studio.adapter.repository;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.CollabOpLogRepository;
import io.github.lnyocly.zhiying.infrastructure.studio.dao.ICollabOpLogDao;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class CollabOpLogRepositoryAdapter implements CollabOpLogRepository {
    private final ICollabOpLogDao dao;

    public CollabOpLogRepositoryAdapter(ICollabOpLogDao dao) {
        this.dao = dao;
    }

    @Override
    public int appendBatch(String workspaceId, long fromSeq, String actorId, List<String> opJsons) {
        if (opJsons == null || opJsons.isEmpty()) {
            return 0;
        }
        return dao.appendBatch(workspaceId, fromSeq, actorId, opJsons);
    }

    @Override
    public List<OpLogEntry> listSince(String workspaceId, long afterSeq, int limit) {
        return dao.listSince(workspaceId, afterSeq, Math.max(1, limit));
    }

    @Override
    public long countSince(String workspaceId, long afterSeq) {
        return dao.countSince(workspaceId, afterSeq);
    }

    @Override
    public List<TimedOpLogEntry> listRecent(String workspaceId, int limit) {
        return dao.listRecent(workspaceId, Math.max(1, limit));
    }
}
