package io.github.lnyocly.zhiying.asset.application;

import io.github.lnyocly.zhiying.common.api.ApiProblem;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;

@Service
public class LocalStorageService implements StorageService {

    private final Path root;

    public LocalStorageService(@Value("${zhiying.storage.root:storage}") String root) {
        this.root = Path.of(root).toAbsolutePath().normalize();
    }

    @Override
    public StoredFile store(String projectId, String assetId, String kind, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "上传文件不能为空", false);
        }
        String originalFilename = safeOriginalFilename(file.getOriginalFilename());
        String extension = extension(originalFilename);
        String filename = UUID.randomUUID() + extension;
        Path target = root.resolve("projects")
                .resolve(projectId)
                .resolve("assets")
                .resolve(assetId)
                .resolve(kind)
                .resolve(filename)
                .normalize();
        if (!target.startsWith(root)) {
            throw storageUnavailable();
        }
        try {
            Files.createDirectories(target.getParent());
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long size;
            try (InputStream input = new DigestInputStream(file.getInputStream(), digest);
                 OutputStream output = Files.newOutputStream(target, StandardOpenOption.CREATE_NEW)) {
                size = input.transferTo(output);
            }
            String storageUri = "storage://projects/" + projectId + "/assets/" + assetId + "/" + kind + "/" + filename;
            return new StoredFile(
                    storageUri,
                    HexFormat.of().formatHex(digest.digest()),
                    size,
                    originalFilename,
                    file.getContentType()
            );
        } catch (Exception exception) {
            try {
                Files.deleteIfExists(target);
            } catch (IOException ignored) {
                // The original storage failure is the useful error for callers.
            }
            throw storageUnavailable();
        }
    }

    private String safeOriginalFilename(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            return "upload";
        }
        String normalized = originalFilename.replace('\\', '/');
        String name = normalized.substring(normalized.lastIndexOf('/') + 1)
                .replaceAll("[\\p{Cntrl}]", "")
                .trim();
        return name.isBlank() ? "upload" : name.substring(0, Math.min(name.length(), 255));
    }

    private String extension(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot <= 0 || dot == filename.length() - 1) {
            return "";
        }
        String extension = filename.substring(dot).toLowerCase(Locale.ROOT);
        return extension.matches("\\.[a-z0-9]{1,8}") ? extension : "";
    }

    private ApiProblem storageUnavailable() {
        return new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "storage_unavailable", "本地存储不可用", true);
    }
}
