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
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "zhiying.storage", name = "type", havingValue = "local", matchIfMissing = true)
public class LocalStorageService implements StorageService {

    private final Path root;
    private final HttpClient downloadClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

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

    @Override
    public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create(sourceUrl))
                .timeout(Duration.ofSeconds(120))
                .GET()
                .build();
        HttpResponse<byte[]> resp = downloadClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
        if (resp.statusCode() >= 400) {
            throw new IllegalStateException("download failed HTTP " + resp.statusCode() + " for " + sourceUrl);
        }
        byte[] bytes = resp.body();
        if (bytes == null || bytes.length == 0) {
            throw new IllegalStateException("download returned empty body for " + sourceUrl);
        }
        String contentType = resp.headers().firstValue("content-type").orElse(null);
        if (contentType != null && contentType.contains(";")) {
            contentType = contentType.substring(0, contentType.indexOf(';')).trim();
        }
        String ext = extensionFromUrl(sourceUrl);
        if (ext.isEmpty() && contentType != null) {
            ext = extensionFromContentType(contentType);
        }
        return writeBytes(projectId, kind, bytes, ext, contentType);
    }

    @Override
    public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) throws Exception {
        byte[] bytes = Base64.getDecoder().decode(base64Data);
        String ext = extensionFromContentType(contentType);
        return writeBytes(projectId, kind, bytes, ext, contentType);
    }

    private StoredFile writeBytes(String projectId, String kind, byte[] bytes, String ext, String contentType) {
        String ct = contentType == null || contentType.isBlank() ? "application/octet-stream" : contentType;
        String filename = UUID.randomUUID() + ext;
        String relativeKey = projectId + "/" + kind + "/" + filename;
        Path target = root.resolve(relativeKey).normalize();
        if (!target.startsWith(root)) {
            throw storageUnavailable();
        }
        try {
            Files.createDirectories(target.getParent());
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(bytes);
            Files.write(target, bytes, StandardOpenOption.CREATE_NEW);
            return new StoredFile(
                    "storage://" + relativeKey,
                    HexFormat.of().formatHex(digest.digest()),
                    bytes.length,
                    filename,
                    ct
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

    private static String extensionFromUrl(String url) {
        String path;
        try {
            path = URI.create(url).getPath();
        } catch (Exception e) {
            return "";
        }
        if (path == null) return "";
        int slash = path.lastIndexOf('/');
        String name = slash >= 0 ? path.substring(slash + 1) : path;
        return StorageObjectKeys.extension(name);
    }

    private static String extensionFromContentType(String contentType) {
        if (contentType == null) return "";
        return switch (contentType.toLowerCase(Locale.ROOT)) {
            case "image/png" -> ".png";
            case "image/jpeg" -> ".jpg";
            case "image/webp" -> ".webp";
            case "image/gif" -> ".gif";
            case "video/mp4" -> ".mp4";
            case "audio/mpeg", "audio/mp3" -> ".mp3";
            case "audio/wav" -> ".wav";
            case "audio/ogg" -> ".ogg";
            default -> "";
        };
    }

    private ApiProblem storageUnavailable() {
        return new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "storage_unavailable", "本地存储不可用", true);
    }
}
