package io.github.lnyocly.zhiying.infrastructure.identity.adapter.repository;

import io.github.lnyocly.zhiying.domain.identity.adapter.repository.NotificationRepository;
import io.github.lnyocly.zhiying.infrastructure.identity.dao.INotificationDao;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;

@Repository
public class NotificationRepositoryAdapter implements NotificationRepository {
    private final INotificationDao dao;

    public NotificationRepositoryAdapter(INotificationDao dao) {
        this.dao = dao;
    }

    @Override
    public void insert(String id, String userId, String type, String title, String body, String projectId) {
        dao.insert(id, userId, type, title, body, projectId);
    }

    @Override
    public List<Item> listRecent(String userId, int limit) {
        return dao.listRecent(userId, Math.max(1, Math.min(limit, 50)));
    }

    @Override
    public int markRead(String userId, String id, Instant readAt) {
        return dao.markRead(userId, id, readAt);
    }

    @Override
    public int markAllRead(String userId, Instant readAt) {
        return dao.markAllRead(userId, readAt);
    }
}
