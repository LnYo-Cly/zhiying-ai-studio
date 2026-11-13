package io.github.lnyocly.zhiying.infrastructure.library.storage;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.types.error.ServiceProblem;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "zhiying.storage", name = "type", havingValue = "local", matchIfMissing = true)
public class LocalStorageService implements StorageService {

    private final Path root;
    private final SafeUrlDownloader downloader = new SafeUrlDownloader();

    public LocalStorageService(@Value("${zhiying.storage.root:storage}") String root) {
        this.root = Path.of(root).toAbsolutePath().normalize();
    }

    @Override
    public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
        if (file == null || file.content().length == 0) {
            throw new ServiceProblem(400, "invalid_request", "上传文件不能为空", false);
        }
        String originalFilename = StorageObjectKeys.safeOriginalFilename(file.originalFilename());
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
            try (InputStream input = new DigestInputStream(new ByteArrayInputStream(file.content()), digest);
                 OutputStream output = Files.newOutputStream(target, StandardOpenOption.CREATE_NEW)) {
                size = input.transferTo(output);
            }
            return new StoredFile(
                    StorageObjectKeys.storageUri(key),
                    HexFormat.of().formatHex(digest.digest()),
                    size,
                    originalFilename,
                    file.contentType()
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
        // 供应商结果 URL 是外部输入：统一经 SafeUrlDownloader（地址拦截、大小上限、禁重定向）。
        SafeUrlDownloader.Downloaded downloaded = downloader.download(sourceUrl);
        String contentType = downloaded.contentType();
        String ext = extensionFromUrl(sourceUrl);
        if (ext.isEmpty() && contentType != null) {
            ext = extensionFromContentType(contentType);
        }
        return writeBytes(projectId, kind, downloaded.bytes(), ext, contentType);
    }

    @Override
    public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) throws Exception {
        byte[] bytes = Base64.getDecoder().decode(base64Data);
        String ext = extensionFromContentType(contentType);
        return writeBytes(projectId, kind, bytes, ext, contentType);
    }

    @Override
    public StoredContent read(String storageUri) {
        Path target = storagePath(storageUri);
        try {
            if (!Files.isRegularFile(target)) {
                throw new ServiceProblem(404, "asset_file_not_found", "资产文件不存在", false);
            }
            return new StoredContent(Files.readAllBytes(target), Files.probeContentType(target));
        } catch (ServiceProblem problem) {
            throw problem;
        } catch (Exception exception) {
            throw storageUnavailable();
        }
    }

    @Override
    public boolean exists(String storageUri) {
        Path target = storagePath(storageUri);
        try {
            return Files.isRegularFile(target);
        } catch (Exception exception) {
            throw storageUnavailable();
        }
    }

    @Override
    public void delete(String storageUri) {
        Path target;
        try {
            target = storagePath(storageUri);
        } catch (ServiceProblem invalid) {
            return;
        }
        try {
            Files.deleteIfExists(target);
        } catch (Exception ignored) {
            // 物理删除失败容忍孤儿对象;下次清理由运维扫盘兜底。
        }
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

    private ServiceProblem storageUnavailable() {
        return new ServiceProblem(503, "storage_unavailable", "本地存储不可用", true);
    }

    private Path storagePath(String storageUri) {
        if (storageUri == null || !storageUri.startsWith("storage://")) {
            throw new ServiceProblem(400, "asset_storage_uri_invalid", "资产存储引用无效", false);
        }
        String key = storageUri.substring("storage://".length()).replace('\\', '/');
        Path target = root.resolve(key).normalize();
        if (!target.startsWith(root)) {
            throw new ServiceProblem(400, "asset_storage_uri_invalid", "资产存储引用无效", false);
        }
        return target;
    }

}
