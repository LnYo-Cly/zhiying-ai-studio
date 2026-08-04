package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.api.library.dto.StorageUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.StorageUploadResponseDTO;

public interface IStorageCase {
    StorageUploadResponseDTO uploadBase64(StorageUploadRequestDTO request);
}
