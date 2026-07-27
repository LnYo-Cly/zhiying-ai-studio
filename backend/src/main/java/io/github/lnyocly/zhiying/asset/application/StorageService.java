package io.github.lnyocly.zhiying.asset.application;

import org.springframework.web.multipart.MultipartFile;

public interface StorageService {

    StoredFile store(String projectId, String assetId, String kind, MultipartFile file);

    /** Download from a URL and store permanently. Returns the storage URI. */
    StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) throws Exception;

    /** Decode base64 data and store. Returns the storage URI. */
    StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) throws Exception;

    record StoredFile(
            String storageUri,
            String checksumSha256,
            long sizeBytes,
            String originalFilename,
            String contentType
    ) {
    }
}
