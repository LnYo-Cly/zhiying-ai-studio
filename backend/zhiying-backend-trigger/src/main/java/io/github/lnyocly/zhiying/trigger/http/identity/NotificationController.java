package io.github.lnyocly.zhiying.trigger.http.identity;

import io.github.lnyocly.zhiying.cases.identity.NotificationCaseImpl;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {

    private final NotificationCaseImpl notifications;

    public NotificationController(NotificationCaseImpl notifications) {
        this.notifications = notifications;
    }

    public record NotificationListResponseDTO(List<Item> notifications) {
        public record Item(String id, String type, String title, String body, String projectId,
                           boolean read, String createdAt) {
        }
    }

    @GetMapping
    public NotificationListResponseDTO list() {
        List<NotificationListResponseDTO.Item> items = notifications.list().stream()
                .map(item -> new NotificationListResponseDTO.Item(item.id(), item.type(), item.title(),
                        item.body(), item.projectId(), item.readAt() != null, item.createdAt().toString()))
                .toList();
        return new NotificationListResponseDTO(items);
    }

    @PostMapping("/{notificationId}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markRead(@PathVariable String notificationId) {
        notifications.markRead(notificationId);
    }

    @PostMapping("/read-all")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markAllRead() {
        notifications.markAllRead();
    }
}
