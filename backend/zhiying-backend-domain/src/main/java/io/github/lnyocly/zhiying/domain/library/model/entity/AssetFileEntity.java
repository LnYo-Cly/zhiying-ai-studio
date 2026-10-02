package io.github.lnyocly.zhiying.domain.library.model.entity;

import java.time.Instant;

public class AssetFileEntity {

    private String id;
    private String assetId;
    private String kind;
    private String storageUri;
    private String checksumSha256;
    private String objectHash;
    private long sizeBytes;
    private String originalFilename;
    private String contentType;
    private Instant createdAt;

    public AssetFileEntity() {
    }

    public AssetFileEntity(
            String id,
            String assetId,
            String kind,
            String storageUri,
            String checksumSha256,
            long sizeBytes,
            String originalFilename,
            String contentType,
            Instant createdAt
    ) {
        this.id = id;
        this.assetId = assetId;
        this.kind = kind;
        this.storageUri = storageUri;
        this.checksumSha256 = checksumSha256;
        this.sizeBytes = sizeBytes;
        this.originalFilename = originalFilename;
        this.contentType = contentType;
        this.createdAt = createdAt;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getAssetId() {
        return assetId;
    }

    public void setAssetId(String assetId) {
        this.assetId = assetId;
    }

    public String getKind() {
        return kind;
    }

    public void setKind(String kind) {
        this.kind = kind;
    }

    public String getStorageUri() {
        return storageUri;
    }

    public void setStorageUri(String storageUri) {
        this.storageUri = storageUri;
    }

    public String getChecksumSha256() {
        return checksumSha256;
    }

    public void setChecksumSha256(String checksumSha256) {
        this.checksumSha256 = checksumSha256;
    }

    public String getObjectHash() {
        return objectHash;
    }

    public void setObjectHash(String objectHash) {
        this.objectHash = objectHash;
    }

    public long getSizeBytes() {
        return sizeBytes;
    }

    public void setSizeBytes(long sizeBytes) {
        this.sizeBytes = sizeBytes;
    }

    public String getOriginalFilename() {
        return originalFilename;
    }

    public void setOriginalFilename(String originalFilename) {
        this.originalFilename = originalFilename;
    }

    public String getContentType() {
        return contentType;
    }

    public void setContentType(String contentType) {
        this.contentType = contentType;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
