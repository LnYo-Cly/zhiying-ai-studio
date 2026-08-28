package io.github.lnyocly.zhiying.domain.identity.adapter.repository;

import java.time.Instant;
import java.util.List;

/** 站内通知（P2）：最小站内信——列表 + 单条已读 + 全部已读。 */
public interface NotificationRepository {

    void insert(String id, String userId, String type, String title, String body, String projectId);

    List<Item> listRecent(String userId, int limit);

    int markRead(String userId, String id, Instant readAt);

    int markAllRead(String userId, Instant readAt);

    record Item(String id, String type, String title, String body, String projectId, Instant readAt, Instant createdAt) {
    }
}
