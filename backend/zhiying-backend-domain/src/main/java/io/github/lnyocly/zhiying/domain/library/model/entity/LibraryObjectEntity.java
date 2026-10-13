package io.github.lnyocly.zhiying.domain.library.model.entity;

import java.time.Instant;

/**
 * 内容寻址物理对象:同一 sha256 全局只存一份,library_asset_file 行是它的引用。
 * status: ready 可复用;deleting 引用计数归零、等待提交后物理删除;pending 供上传握手预留。
 */
public class LibraryObjectEntity {

    public static final String STATUS_READY = "ready";
    public static final String STATUS_DELETING = "deleting";

    private String contentHash;
    private String storageUri;
    private long sizeBytes;
    private String contentType;
    private String status;
    private Instant createdAt;

    public LibraryObjectEntity() {
    }

    public LibraryObjectEntity(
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
