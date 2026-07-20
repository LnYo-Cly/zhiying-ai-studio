package io.github.lnyocly.zhiying.asset.application;

import io.github.lnyocly.zhiying.common.api.ApiProblem;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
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
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "zhiying.storage", name = "type", havingValue = "local", matchIfMissing = true)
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
        String originalFilename = StorageObjectKeys.safeOriginalFilename(file.getOriginalFilename());
        String extension = StorageObjectKeys.extension(originalFilename);
        String filename = UUID.randomUUID() + extension;
        String key = StorageObjectKeys.assetFileKey(projectId, assetId, kind, filename);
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
            return new StoredFile(
                    StorageObjectKeys.storageUri(key),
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

    private ApiProblem storageUnavailable() {
        return new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "storage_unavailable", "本地存储不可用", true);
    }
}
