package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerDraftRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * C3 策略接线：Composer 只在 video 模态上询问项目视频开关，且发生在任何计费/模型解析之前。
 * 完整的报价/提交矩阵见 {@link ComposerGenerationCaseTest}（本类只钉策略接线）。
 */
class ComposerGenerationCaseImplTest {

    @Test
    void videoQuoteSurfacesThePolicyProblemBeforeBilling() {
        ProjectAccessGuard guard = mock(ProjectAccessGuard.class);
        doThrow(new ApiProblem(HttpStatus.FORBIDDEN, "project_action_restricted", "限制了视频生成", false))
                .when(guard).requireVideoGenerationAllowed("project-1", "user-1");

        ApiProblem denied = assertThrows(ApiProblem.class,
                () -> service(guard).quote(draft("video", "video-blocked")));

        assertEquals("project_action_restricted", denied.code());
        verify(guard).requireVideoGenerationAllowed("project-1", "user-1");
    }

    @Test
    void imageQuoteNeverConsultsTheVideoSwitch() {
        ProjectAccessGuard guard = mock(ProjectAccessGuard.class);
        doThrow(new ApiProblem(HttpStatus.FORBIDDEN, "project_action_restricted", "限制了视频生成", false))
                .when(guard).requireVideoGenerationAllowed(anyString(), anyString());

        // 本用例只钉策略接线：后续模型目录/计费依赖未装配，允许在此失败。
        try {
            service(guard).quote(draft("image", "image-allowed"));
        } catch (RuntimeException expected) {
            // 未装配的下游依赖（模型目录/计费）在该用例里不是断言对象。
        }

        verify(guard, never()).requireVideoGenerationAllowed(anyString(), anyString());
    }

    private static ComposerGenerationCaseImpl service(ProjectAccessGuard guard) {
        ProjectRepository projects = mock(ProjectRepository.class);
        when(projects.findRole("project-1", "user-1")).thenReturn(ProjectRepository.ROLE_EDITOR);
        return new ComposerGenerationCaseImpl(
                () -> "user-1", projects, null, null, null, null, null, null, null, null, null,
                new ObjectMapper(), 300, false, guard);
    }

    private static ComposerDraftRequestDTO draft(String modality, String clientRequestId) {
        return new ComposerDraftRequestDTO("1", "project-1", "node-1", modality, modality, "generate",
                "一段画面", null, List.of(), "video-model", Map.of(), clientRequestId);
    }
}
