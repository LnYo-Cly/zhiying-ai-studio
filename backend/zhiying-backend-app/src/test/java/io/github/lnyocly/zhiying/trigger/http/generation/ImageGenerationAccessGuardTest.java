package io.github.lnyocly.zhiying.trigger.http.generation;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.generation.dto.ImageGenerationRequestDTO;
import io.github.lnyocly.zhiying.cases.generation.ImageGenerationCaseImpl;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.ImageGenerationPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ImageGenerationAccessGuardTest {

    @Test
    void controllerPropagatesApiProblemWhenProjectAccessDeniedOnGenerateAndEdit() throws Exception {
        ImageGenerationPort port = mock(ImageGenerationPort.class);
        when(port.isConfigured()).thenReturn(true);
        when(port.isEditConfigured()).thenReturn(true);
        ProjectRepository projects = mock(ProjectRepository.class);
        when(projects.findRole("proj-1", "viewer-1")).thenReturn(ProjectRepository.ROLE_VIEWER);

        ImageGenerationCaseImpl viewerCase = new ImageGenerationCaseImpl(
                port, () -> "viewer-1", new ProjectAccessGuard(projects, () -> "viewer-1"));
        ImageGenerationController controller = new ImageGenerationController(viewerCase);

        ApiProblem genForbidden = assertThrows(ApiProblem.class, () -> controller.generate(
                new ImageGenerationRequestDTO("flux", "prompt", "1024x1024", 1, "proj-1")));
        assertEquals(HttpStatus.FORBIDDEN, genForbidden.status());

        ApiProblem editNotFound = assertThrows(ApiProblem.class, () -> controller.edit(
                new ImageGenerationController.ImageEditRequest("flux", "edit", "https://img", "1024x1024", "proj-other")));
        assertEquals(HttpStatus.NOT_FOUND, editNotFound.status());

        verify(port, never()).generate(anyString(), any(), anyString(), anyString(), anyString(), anyInt());
        verify(port, never()).edit(anyString(), any(), anyString(), anyString(), anyList(), any(), anyString(), anyInt(), any());
    }

    @Test
    void editorAndProjectlessRequestsProceedToImagePort() throws Exception {
        ImageGenerationPort port = mock(ImageGenerationPort.class);
        when(port.isConfigured()).thenReturn(true);
        when(port.generate("editor-1", "proj-1", "flux", "prompt", "1024x1024", 1))
                .thenReturn(List.of(new StorageService.StoredFile("storage://proj-1/image/1.png", "sha", 10, "1.png", "image/png")));
        when(port.generate("editor-1", null, "flux", "prompt", "1024x1024", 1))
                .thenReturn(List.of(new StorageService.StoredFile("storage://user/image/2.png", "sha", 10, "2.png", "image/png")));

        ProjectRepository projects = mock(ProjectRepository.class);
        when(projects.findRole("proj-1", "editor-1")).thenReturn(ProjectRepository.ROLE_EDITOR);

        ImageGenerationCaseImpl editorCase = new ImageGenerationCaseImpl(
                port, () -> "editor-1", new ProjectAccessGuard(projects, () -> "editor-1"));
        ImageGenerationController controller = new ImageGenerationController(editorCase);

        var projectRes = controller.generate(new ImageGenerationRequestDTO("flux", "prompt", "1024x1024", 1, " proj-1 "));
        assertEquals(HttpStatus.OK, projectRes.getStatusCode());
        assertEquals("storage://proj-1/image/1.png", projectRes.getBody().images().get(0).url());

        var unscopedRes = controller.generate(new ImageGenerationRequestDTO("flux", "prompt", "1024x1024", 1, null));
        assertEquals(HttpStatus.OK, unscopedRes.getStatusCode());
    }
}
