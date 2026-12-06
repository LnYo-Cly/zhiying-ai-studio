package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.SaveAgentSkillRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AgentSkillCatalogCaseTest {

    @Test
    void saveNormalizesRuntimeNameAndKeepsSkillBodyServerSide() {
        SkillCatalogPort catalog = mock(SkillCatalogPort.class);
        when(catalog.listDefinitions()).thenReturn(List.of());

        var response = new AgentSkillCatalogCaseImpl(catalog).save(new SaveAgentSkillRequestDTO(
                null, "Writer", "写作助手", null, null, null, null, null, null, null, "# 指令"));

        assertEquals("writer", response.runtimeName());
        assertEquals("写作助手", response.displayName());
        assertEquals("通用", response.category());
        verify(catalog).save(org.mockito.ArgumentMatchers.argThat(skill ->
                skill.publicId().startsWith("skill_")
                        && "writer".equals(skill.runtimeName())
                        && "# 指令".equals(skill.content())));
    }

    @Test
    void saveRejectsContentOutsideAi4jLimit() {
        SkillCatalogPort catalog = mock(SkillCatalogPort.class);
        String oversized = "x".repeat(12_001);
        assertThrows(RuntimeException.class, () -> new AgentSkillCatalogCaseImpl(catalog).save(
                new SaveAgentSkillRequestDTO(null, "writer", "写作助手", null, null, null,
                        null, null, null, null, oversized)));
    }

    @Test
    void saveAndDeleteRejectNullRequestWithBadRequest() {
        AgentSkillCatalogCaseImpl service = new AgentSkillCatalogCaseImpl(mock(SkillCatalogPort.class));

        io.github.lnyocly.zhiying.api.error.ApiProblem saveErr =
                assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class, () -> service.save(null));
        assertEquals(org.springframework.http.HttpStatus.BAD_REQUEST, saveErr.status());
        assertEquals("INVALID_SKILL", saveErr.code());

        io.github.lnyocly.zhiying.api.error.ApiProblem deleteErr =
                assertThrows(io.github.lnyocly.zhiying.api.error.ApiProblem.class, () -> service.delete(null));
        assertEquals(org.springframework.http.HttpStatus.BAD_REQUEST, deleteErr.status());
        assertEquals("INVALID_SKILL", deleteErr.code());
    }
}
