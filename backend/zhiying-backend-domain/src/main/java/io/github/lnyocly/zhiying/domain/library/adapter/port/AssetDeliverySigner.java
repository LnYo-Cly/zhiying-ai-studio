package io.github.lnyocly.zhiying.domain.library.adapter.port;

public interface AssetDeliverySigner {
    String sign(String projectId, String assetId, String fileId, String ownerUserId, long expiresEpochSecond);

    boolean verify(
            String projectId,
            String assetId,
            String fileId,
            String ownerUserId,
            long expiresEpochSecond,
            String signature
    );
}
