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
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.UUID;

@Service
@ConditionalOnProperty(prefix = "zhiying.storage", name = "type", havingValue = "s3")
public class S3StorageService implements StorageService {

    private final S3Client s3;
    private final String bucket;

    public S3StorageService(S3Client s3, StorageProperties properties) {
        this.s3 = s3;
        this.bucket = S3StorageConfig.required(properties.getS3().getBucket(), "bucket");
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

    private String contentType(MultipartFile file) {
        String contentType = file.getContentType();
        return contentType == null || contentType.isBlank() ? "application/octet-stream" : contentType;
    }
}
