package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.library.dto.StorageUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.StorageUploadResponseDTO;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StorageCaseImplTest {

    @Test
    void uploadToForeignOrViewerProjectRejectedBeforeStorageWrite() throws Exception {
        StorageService storage = mock(StorageService.class);
        ProjectRepository projects = mock(ProjectRepository.class);
        when(projects.findRole("proj-1", "viewer-1")).thenReturn(ProjectRepository.ROLE_VIEWER);

        StorageCaseImpl outsider = new StorageCaseImpl(storage, () -> "outsider",
                new ProjectAccessGuard(projects, () -> "outsider"));
        StorageCaseImpl viewer = new StorageCaseImpl(storage, () -> "viewer-1",
                new ProjectAccessGuard(projects, () -> "viewer-1"));

        StorageUploadRequestDTO req = new StorageUploadRequestDTO("AAAA", "image/png", "director-capture", "proj-1");
        ApiProblem notFound = assertThrows(ApiProblem.class, () -> outsider.uploadBase64(req));
        assertEquals(HttpStatus.NOT_FOUND, notFound.status());

        ApiProblem forbidden = assertThrows(ApiProblem.class, () -> viewer.uploadBase64(req));
        assertEquals(HttpStatus.FORBIDDEN, forbidden.status());

        verify(storage, never()).storeFromBase64(anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void uploadWithEditorRoleOrBlankProjectIdSucceeds() throws Exception {
        StorageService storage = mock(StorageService.class);
        ProjectRepository projects = mock(ProjectRepository.class);
        when(projects.findRole("proj-1", "editor-1")).thenReturn(ProjectRepository.ROLE_EDITOR);
        when(storage.storeFromBase64("proj-1", "image", "AAAA", "image/png"))
                .thenReturn(new StorageService.StoredFile("storage://proj-1/image/1.png", "sha", 3, "1.png", "image/png"));
        when(storage.storeFromBase64("user-editor-1", "image", "AAAA", "image/png"))
                .thenReturn(new StorageService.StoredFile("storage://user-editor-1/image/2.png", "sha", 3, "2.png", "image/png"));

        StorageCaseImpl editor = new StorageCaseImpl(storage, () -> "editor-1",
                new ProjectAccessGuard(projects, () -> "editor-1"));

        StorageUploadResponseDTO projectResp = editor.uploadBase64(
                new StorageUploadRequestDTO("data:image/png;base64,AAAA", "image/png", "image", " proj-1 "));
        assertTrue(projectResp.ok());
        assertEquals("storage://proj-1/image/1.png", projectResp.url());

        StorageUploadResponseDTO personalResp = editor.uploadBase64(
                new StorageUploadRequestDTO("AAAA", "image/png", "image", " "));
        assertTrue(personalResp.ok());
        assertEquals("storage://user-editor-1/image/2.png", personalResp.url());
    }
}
