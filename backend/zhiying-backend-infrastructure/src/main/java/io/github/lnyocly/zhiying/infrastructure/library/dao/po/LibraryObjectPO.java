package io.github.lnyocly.zhiying.infrastructure.library.dao.po;

import java.time.Instant;

public class LibraryObjectPO {

    private String contentHash;
    private String storageUri;
    private long sizeBytes;
    private String contentType;
    private String status;
    private Instant createdAt;

    public LibraryObjectPO() {
    }

    public LibraryObjectPO(
            String contentHash,
            String storageUri,
            long sizeBytes,
            String contentType,
            String status,
            Instant createdAt
    ) {
        this.contentHash = contentHash;
        this.storageUri = storageUri;
        this.sizeBytes = sizeBytes;
        this.contentType = contentType;
        this.status = status;
        this.createdAt = createdAt;
    }

    public String getContentHash() {
        return contentHash;
    }

    public void setContentHash(String contentHash) {
        this.contentHash = contentHash;
    }

    public String getStorageUri() {
        return storageUri;
    }

    public void setStorageUri(String storageUri) {
        this.storageUri = storageUri;
    }

    public long getSizeBytes() {
        return sizeBytes;
    }

    public void setSizeBytes(long sizeBytes) {
        this.sizeBytes = sizeBytes;
    }

    public String getContentType() {
        return contentType;
    }

    public void setContentType(String contentType) {
        this.contentType = contentType;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
