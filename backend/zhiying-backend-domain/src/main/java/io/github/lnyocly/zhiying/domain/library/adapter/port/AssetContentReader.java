package io.github.lnyocly.zhiying.domain.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService.StoredContent;

/**
 * Reads stored bytes of an existing project asset. Used by generation paths that need the
 * asset content itself (e.g. image edit / 图生图 sends the source image to the provider).
 *
 * <p>{@link #presignGetUrl} exposes a short-lived public GET URL for the same asset —
 * the storage endpoint is public (RustFS/S3), so external providers can fetch it
 * directly; implementations without a public endpoint return null and callers fall
 * back to inline bytes.
 *
 * <p>W4b 复用指纹要的是「归属资产的内容哈希」而不是客户端给的 URL 或哈希:
 * {@link #ownedContentHash} 在服务端按 project+owner 校验归属后再解析内容寻址对象哈希;
 * {@link #availableStoredFile} 按内容哈希回读仍然存在的持久化对象——引用计数删除后对象行消失。
 */
public interface AssetContentReader {
    StoredContent read(String projectId, String assetId);

    /** 临时公网 GET URL（编辑源图直传外部网关）；不可用时返回 null。 */
    default String presignGetUrl(String projectId, String assetId, java.time.Duration ttl) {
        return null;
    }

    /**
     * 归属资产的内容哈希（内容寻址对象哈希）。服务端解析，绝不信任客户端提交的哈希:
     * 资产不属于该 project+owner、已软删、或没有可解析的文件/对象哈希时返回 null。
     */
    default String ownedContentHash(String projectId, String ownerUserId, String assetId, String assetFileId) {
        return null;
    }

    /**
     * 按内容哈希回读仍可用的持久化对象元数据；对象不存在或正在删除返回 null。
     * 只读元数据，不下载、不重算哈希。
     */
    default StorageService.StoredFile availableStoredFile(String contentHash) {
        return null;
    }
}
