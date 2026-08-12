package io.github.lnyocly.zhiying.trigger.http.library;

import io.github.lnyocly.zhiying.api.library.dto.StorageUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.StorageUploadResponseDTO;
import io.github.lnyocly.zhiying.cases.library.IStorageCase;
import org.springframework.web.bind.annotation.*;

/**
 * Generic storage upload for frontend-generated content (director desk captures,
 * base64 images, audio recordings). This is the bridge between ephemeral browser
 * data and permanent RustFS storage.
 */
@RestController
@RequestMapping("/api/v1/storage")
public class StorageController {

    private final IStorageCase storageCase;

    public StorageController(IStorageCase storageCase) {
        this.storageCase = storageCase;
    }

    /**
     * Upload base64-encoded data (images from director desk, canvas screenshots, etc.)
     * and get back a permanent RustFS URL.
     */
    @PostMapping("/upload-base64")
    public StorageUploadResponseDTO uploadBase64(@RequestBody StorageUploadRequestDTO request) {
        return storageCase.uploadBase64(request);
    }
}
