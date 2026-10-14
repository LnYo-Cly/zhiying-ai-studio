package io.github.lnyocly.zhiying.infrastructure.library.storage;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.types.error.ServiceProblem;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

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

    private static final Logger log = LoggerFactory.getLogger(S3StorageService.class);

    private final S3Client s3;
    private final S3Presigner presigner;
    private final String bucket;
    private final String publicEndpoint;
    private final HttpClient downloadClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public S3StorageService(S3Client s3, S3Presigner presigner, StorageProperties properties) {
        this.s3 = s3;
        this.presigner = presigner;
        this.bucket = S3StorageConfig.required(properties.getS3().getBucket(), "bucket");
        String ep = properties.getS3().getEndpoint();
        if (ep != null && ep.endsWith("/")) {
            ep = ep.substring(0, ep.length() - 1);
        }
        this.publicEndpoint = ep == null ? "" : ep;
    }

    @Override
    public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
        if (file == null || file.content().length == 0) {
            throw new ServiceProblem(400, "invalid_request", "上传文件不能为空", false);
        }
        String originalFilename = StorageObjectKeys.safeOriginalFilename(file.originalFilename());
        String filename = UUID.randomUUID() + StorageObjectKeys.extension(originalFilename);
        String key = StorageObjectKeys.assetFileKey(projectId, assetId, kind, filename);
        String contentType = file.contentType() == null || file.contentType().isBlank()
                ? "application/octet-stream" : file.contentType();
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = new DigestInputStream(new java.io.ByteArrayInputStream(file.content()), digest)) {
                s3.putObject(PutObjectRequest.builder()
                                .bucket(bucket)
                                .key(key)
                                .contentType(contentType)
                                .build(),
                        RequestBody.fromInputStream(input, file.content().length));
            }
            return new StoredFile(
                    StorageObjectKeys.storageUri(key),
                    HexFormat.of().formatHex(digest.digest()),
                    file.content().length,
                    originalFilename,
                    contentType
            );
        } catch (Exception exception) {
            // 对外仍是 503 泛错；记因用于区分凭据/超时/DNS，下次不再盲猜。
            log.warn("s3 put failed bucket={} key={}: {}", bucket, key, exception.toString());
            throw new ServiceProblem(503, "storage_unavailable", "对象存储不可用", true);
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

    @Override
    public StoredContent read(String storageUri) {
        String key = storageKey(storageUri);
        try {
            var response = s3.getObjectAsBytes(GetObjectRequest.builder().bucket(bucket).key(key).build());
            return new StoredContent(response.asByteArray(), response.response().contentType());
        } catch (software.amazon.awssdk.services.s3.model.NoSuchKeyException exception) {
            throw new ServiceProblem(404, "asset_file_not_found", "资产文件不存在", false);
        } catch (Exception exception) {
            throw new ServiceProblem(503, "storage_unavailable", "对象存储不可用", true);
        }
    }

    @Override
    public boolean exists(String storageUri) {
        String key = storageKey(storageUri);
        try {
            s3.headObject(software.amazon.awssdk.services.s3.model.HeadObjectRequest.builder()
                    .bucket(bucket).key(key).build());
            return true;
        } catch (software.amazon.awssdk.services.s3.model.NoSuchKeyException exception) {
            return false;
        } catch (software.amazon.awssdk.services.s3.model.S3Exception exception) {
            // HEAD 没有响应体，SDK 不一定映射成 NoSuchKeyException，404 一律按「不存在」。
            if (exception.statusCode() == 404) {
                return false;
            }
            throw new ServiceProblem(503, "storage_unavailable", "对象存储不可用", true);
        } catch (Exception exception) {
            // 问不到 ≠ 不存在：不可达必须抛出去让调用方如实 503，而不是触发无谓重传。
            throw new ServiceProblem(503, "storage_unavailable", "对象存储不可用", true);
        }
    }

    @Override
    public void delete(String storageUri) {
        String key;
        try {
            key = storageKey(storageUri);
        } catch (ServiceProblem invalid) {
            return;
        }
        try {
            s3.deleteObject(software.amazon.awssdk.services.s3.model.DeleteObjectRequest.builder()
                    .bucket(bucket).key(key).build());
        } catch (Exception ignored) {
            // 物理删除失败容忍孤儿对象;S3 删除本身幂等,可重试由运维兜底。
        }
    }

    @Override
    public String presignGetUrl(String storageUri, Duration ttl) {
        try {
            GetObjectRequest get = GetObjectRequest.builder().bucket(bucket).key(storageKey(storageUri)).build();
            return presigner.presignGetObject(GetObjectPresignRequest.builder()
                            .signatureDuration(ttl == null ? Duration.ofMinutes(15) : ttl)
                            .getObjectRequest(get)
                            .build())
                    .url().toString();
        } catch (Exception exception) {
            return null;
        }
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
                    StorageObjectKeys.storageUri(key),
                    HexFormat.of().formatHex(digest.digest()),
                    bytes.length,
                    filename,
                    ct
            );
        } catch (Exception exception) {
            log.warn("s3 put failed bucket={} key={}: {}", bucket, key, exception.toString());
            throw new ServiceProblem(503, "storage_unavailable", "对象存储不可用", true);
        }
    }

    private String storageKey(String storageUri) {
        // 兼容历史行：uploadBytes 曾把公网 URL 当 storageUri 落库（与 read 的
        // storage:// 方言自相矛盾），这里从 URL 提取 bucket 后的 key 还原。
        if (storageUri != null && storageUri.startsWith("http")) {
            int marker = storageUri.indexOf("/" + bucket + "/");
            if (marker >= 0) {
                return storageUri.substring(marker + bucket.length() + 2);
            }
        }
        if (storageUri == null || !storageUri.startsWith("storage://")) {
            throw new ServiceProblem(400, "asset_storage_uri_invalid", "资产存储引用无效", false);
        }
        String key = storageUri.substring("storage://".length());
        if (key.isBlank() || key.startsWith("/") || key.contains("..") || key.contains("\\")) {
            throw new ServiceProblem(400, "asset_storage_uri_invalid", "资产存储引用无效", false);
        }
        return key;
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

}
