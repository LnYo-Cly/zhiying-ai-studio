package io.github.lnyocly.zhiying.infrastructure.library.storage;

import java.util.Locale;

final class StorageObjectKeys {

    private StorageObjectKeys() {
    }

    static String assetFileKey(String projectId, String assetId, String kind, String filename) {
        return "projects/" + projectId + "/assets/" + assetId + "/" + kind + "/" + filename;
    }

    static String storageUri(String key) {
        return "storage://" + key;
    }

    static String safeOriginalFilename(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            return "upload";
        }
        String normalized = originalFilename.replace('\\', '/');
        String name = normalized.substring(normalized.lastIndexOf('/') + 1)
                .replaceAll("[\\p{Cntrl}]", "")
                .trim();
        return name.isBlank() ? "upload" : name.substring(0, Math.min(name.length(), 255));
    }

    static String extension(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot <= 0 || dot == filename.length() - 1) {
            return "";
        }
        String extension = filename.substring(dot).toLowerCase(Locale.ROOT);
        return extension.matches("\\.[a-z0-9]{1,8}") ? extension : "";
    }
}
