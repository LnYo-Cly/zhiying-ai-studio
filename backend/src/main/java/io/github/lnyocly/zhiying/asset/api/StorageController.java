package io.github.lnyocly.zhiying.asset.api;

import io.github.lnyocly.zhiying.asset.application.StorageService;
import io.github.lnyocly.zhiying.common.security.CurrentUserService;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * Generic storage upload for frontend-generated content (director desk captures,
 * base64 images, audio recordings). This is the bridge between ephemeral browser
 * data and permanent RustFS storage.
 */
@RestController
@RequestMapping("/api/v1/storage")
public class StorageController {

    private final StorageService storageService;
    private final CurrentUserService currentUserService;

    public StorageController(StorageService storageService, CurrentUserService currentUserService) {
        this.storageService = storageService;
        this.currentUserService = currentUserService;
    }

    /**
     * Upload base64-encoded data (images from director desk, canvas screenshots, etc.)
     * and get back a permanent RustFS URL.
     */
    @PostMapping("/upload-base64")
    public Map<String, Object> uploadBase64(@RequestBody Map<String, String> body) {
        String base64Data = body.get("base64");
        String contentType = body.getOrDefault("contentType", "image/png");
        String kind = body.getOrDefault("kind", "image");
        String projectId = body.getOrDefault("projectId", "user-" + currentUserService.userId());

        // Strip data URI prefix if present (data:image/png;base64,...)
        if (base64Data != null && base64Data.contains(",")) {
            String[] parts = base64Data.split(",", 2);
            if (parts.length == 2) {
                base64Data = parts[1];
            }
        }

        try {
            StorageService.StoredFile stored = storageService.storeFromBase64(projectId, kind, base64Data, contentType);
            return Map.of("ok", true, "url", stored.storageUri());
        } catch (Exception ex) {
            return Map.of("ok", false, "error", ex.getMessage());
        }
    }
}
