package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.NotificationRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * 站内通知（P2）：最小站内信。通知写入是尽力而为——失败只记日志，
 * 绝不影响主流程（邀请/生成结算语义在前，通知在后）。
 */
@Service
public class NotificationCaseImpl {

    private static final Logger log = LoggerFactory.getLogger(NotificationCaseImpl.class);
    private static final int RECENT_LIMIT = 30;

    private final NotificationRepository notifications;
    private final CurrentUserPort currentUser;

    public NotificationCaseImpl(NotificationRepository notifications, CurrentUserPort currentUser) {
        this.notifications = notifications;
        this.currentUser = currentUser;
    }

    public List<NotificationRepository.Item> list() {
        return notifications.listRecent(currentUser.userId(), RECENT_LIMIT);
    }

    public void markRead(String notificationId) {
        notifications.markRead(currentUser.userId(), notificationId, Instant.now());
    }

    public void markAllRead() {
        notifications.markAllRead(currentUser.userId(), Instant.now());
    }

    /** 产生点共用：通知失败静默（主流程语义优先）。 */
    public void trySend(String userId, String type, String title, String body, String projectId) {
        if (userId == null || userId.isBlank()) {
            return;
        }
        try {
            notifications.insert("ntf_" + UUID.randomUUID(), userId, type, title, body, projectId);
        } catch (Exception exception) {
            log.warn("notification insert failed for {}: {}", userId, exception.toString());
        }
    }
}
