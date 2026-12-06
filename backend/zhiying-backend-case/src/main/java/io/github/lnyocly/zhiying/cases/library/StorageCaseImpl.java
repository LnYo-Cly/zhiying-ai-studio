package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.api.library.dto.StorageUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.StorageUploadResponseDTO;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.springframework.stereotype.Service;

@Service
public class StorageCaseImpl implements IStorageCase {
    private final StorageService storage;
    private final CurrentUserPort currentUser;
    private final ProjectAccessGuard accessGuard;

    public StorageCaseImpl(StorageService storage, CurrentUserPort currentUser, ProjectAccessGuard accessGuard) {
        this.storage = storage;
        this.currentUser = currentUser;
        this.accessGuard = accessGuard;
    }

    @Override
    public StorageUploadResponseDTO uploadBase64(StorageUploadRequestDTO request) {
        String base64Data = request.base64();
        String contentType = request.contentType() == null ? "image/png" : request.contentType();
        String kind = request.kind() == null ? "image" : request.kind();
        String projectId;
        if (request.projectId() == null || request.projectId().isBlank()) {
            projectId = "user-" + currentUser.userId();
        } else {
            projectId = request.projectId().trim();
            accessGuard.requireAccess(projectId, ProjectAccessGuard.ROLE_EDITOR);
        }

        if (base64Data != null && base64Data.contains(",")) {
            base64Data = base64Data.split(",", 2)[1];
        }

        try {
            StorageService.StoredFile stored = storage.storeFromBase64(projectId, kind, base64Data, contentType);
            return new StorageUploadResponseDTO(true, stored.storageUri(), null);
        } catch (Exception exception) {
            return new StorageUploadResponseDTO(false, null, exception.getMessage());
        }
    }
}
