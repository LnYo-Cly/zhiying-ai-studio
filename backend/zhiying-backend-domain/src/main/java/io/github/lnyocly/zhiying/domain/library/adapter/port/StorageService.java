package io.github.lnyocly.zhiying.domain.library.adapter.port;

public interface StorageService {

    StoredFile store(String projectId, String assetId, String kind, UploadFile file);

    /** Download from a URL and store permanently. Returns the storage URI. */
    StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) throws Exception;

    /** Decode base64 data and store. Returns the storage URI. */
    StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) throws Exception;

    /** Resolve an internal storage URI without exposing its physical location. */
    StoredContent read(String storageUri);

    /**
     * 对象是否仍可读。内容寻址去重在复用对象行前必须过这一关：对象行的 ready 只是
     * 记账断言，存储端点/桶切换或外部删除后可能与物理现实不符，此时复用会给出
     * 「上传成功」但内容取回失败的假成功。
     *
     * 语义边界：返回 false 只代表「确定不存在」；存储不可达必须抛异常（调用方转 503），
     * 不得把「问不到」当成「不存在」——那会把一次故障变成无谓重传。
     */
    boolean exists(String storageUri);

    /**
     * 物理删除一个对象。仅在引用计数归零、事务提交之后调用;
     * 实现必须幂等(对象不存在视为已删),失败由调用方容忍为孤儿对象。
     */
    void delete(String storageUri);

    /**
     * 为对象生成临时可公网拉取的 GET URL（给外部生成网关做编辑源图）。
     * 公网 S3 实现返回 presigned URL；本地/不支持实现返回 null，调用方回落 data URI。
     */
    default String presignGetUrl(String storageUri, java.time.Duration ttl) {
        return null;
    }

    record UploadFile(byte[] content, String originalFilename, String contentType) {
        public UploadFile {
            if (content == null) {
                throw new IllegalArgumentException("content must not be null");
            }
        }
    }

    record StoredFile(
            String storageUri,
            String checksumSha256,
            long sizeBytes,
            String originalFilename,
            String contentType
    ) {
    }

    record StoredContent(byte[] content, String contentType) {
        public StoredContent {
            if (content == null) {
                throw new IllegalArgumentException("content must not be null");
            }
        }
    }
}
