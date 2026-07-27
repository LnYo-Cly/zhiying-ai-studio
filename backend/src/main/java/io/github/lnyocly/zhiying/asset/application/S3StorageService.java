package io.github.lnyocly.zhiying.asset.application;

import io.github.lnyocly.zhiying.common.api.ApiProblem;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "zhiying.storage", name = "type", havingValue = "s3")
public class S3StorageService implements StorageService {

    private final S3Client s3;
    private final String bucket;
    private final String publicEndpoint;
    private final HttpClient downloadClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public S3StorageService(S3Client s3, StorageProperties properties) {
        this.s3 = s3;
        this.bucket = S3StorageConfig.required(properties.getS3().getBucket(), "bucket");
        String ep = properties.getS3().getEndpoint();
        if (ep != null && ep.endsWith("/")) {
            ep = ep.substring(0, ep.length() - 1);
        }
        this.publicEndpoint = ep == null ? "" : ep;
    }

    @Override
    public StoredFile store(String projectId, String assetId, String kind, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "上传文件不能为空", false);
        }
        String originalFilename = StorageObjectKeys.safeOriginalFilename(file.getOriginalFilename());
        String filename = UUID.randomUUID() + StorageObjectKeys.extension(originalFilename);
        String key = StorageObjectKeys.assetFileKey(projectId, assetId, kind, filename);
        String contentType = contentType(file);
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = new DigestInputStream(file.getInputStream(), digest)) {
                s3.putObject(PutObjectRequest.builder()
                                .bucket(bucket)
                                .key(key)
                                .contentType(contentType)
                                .build(),
                        RequestBody.fromInputStream(input, file.getSize()));
            }
            return new StoredFile(
                    StorageObjectKeys.storageUri(key),
                    HexFormat.of().formatHex(digest.digest()),
                    file.getSize(),
                    originalFilename,
                    contentType
            );
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "storage_unavailable", "对象存储不可用", true);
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
        return uploadBytes(projectId, kind, bytes, ext, contentType);
    }

    @Override
    public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) throws Exception {
        byte[] bytes = Base64.getDecoder().decode(base64Data);
        String ext = extensionFromContentType(contentType);
        return uploadBytes(projectId, kind, bytes, ext, contentType);
    }

    private StoredFile uploadBytes(String projectId, String kind, byte[] bytes, String ext, String contentType) {
        String ct = contentType == null || contentType.isBlank() ? "application/octet-stream" : contentType;
        String filename = UUID.randomUUID() + ext;
        String key = projectId + "/" + kind + "/" + filename;
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(bytes);
            s3.putObject(PutObjectRequest.builder()
                            .bucket(bucket)
                            .key(key)
                            .contentType(ct)
                            .build(),
                    RequestBody.fromBytes(bytes));
            return new StoredFile(
                    publicEndpoint + "/" + bucket + "/" + key,
                    HexFormat.of().formatHex(digest.digest()),
                    bytes.length,
                    filename,
                    ct
            );
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "storage_unavailable", "对象存储不可用", true);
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

    private String contentType(MultipartFile file) {
        String contentType = file.getContentType();
        return contentType == null || contentType.isBlank() ? "application/octet-stream" : contentType;
    }
}
