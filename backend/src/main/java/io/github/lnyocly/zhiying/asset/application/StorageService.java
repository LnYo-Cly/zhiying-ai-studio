package io.github.lnyocly.zhiying.asset.application;

import org.springframework.web.multipart.MultipartFile;

public interface StorageService {

    StoredFile store(String projectId, String assetId, String kind, MultipartFile file);

    record StoredFile(
            String storageUri,
            String checksumSha256,
            long sizeBytes,
            String originalFilename,
            String contentType
    ) {
    }
}
