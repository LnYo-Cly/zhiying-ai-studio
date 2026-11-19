package io.github.lnyocly.zhiying.trigger.http.studio;

import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.Item;
import io.github.lnyocly.zhiying.api.studio.dto.ProjectMemberDTOs.ProjectActionPolicyDTO;
import io.github.lnyocly.zhiying.cases.studio.IProjectMemberCase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * C3 路由判别：`PATCH /members/policy` 与 `PATCH /members/{userId}` 共享前缀，
 * 精确段必须优先，否则策略开关会被当成「改某个 userId 的角色」。
 */
class ProjectMemberPolicyRoutingTest {

    private final IProjectMemberCase members = mock(IProjectMemberCase.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.standaloneSetup(new ProjectMemberController(members)).build();
    }

    @Test
    void policyPatchIsNotCapturedByTheUserIdRoute() throws Exception {
        when(members.updatePolicy(eq("prj_1"), any())).thenReturn(new ProjectActionPolicyDTO(false, true));

        mvc.perform(patch("/api/v1/projects/prj_1/members/policy")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"editorCanApproveAgent\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.editorCanApproveAgent").value(false))
                .andExpect(jsonPath("$.editorCanGenerateVideo").value(true));

        verify(members).updatePolicy(eq("prj_1"), any());
        verify(members, never()).updateRole(anyString(), anyString(), any());
    }

    @Test
    void memberRolePatchStillRoutesToTheUserRoute() throws Exception {
        when(members.updateRole(eq("prj_1"), eq("usr_a"), any()))
                .thenReturn(new Item("usr_a", "a@example.test", "甲", "viewer", Instant.parse("2026-01-01T00:00:00Z")));

        mvc.perform(patch("/api/v1/projects/prj_1/members/usr_a")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"viewer\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("viewer"));

        verify(members).updateRole(eq("prj_1"), eq("usr_a"), any());
        verify(members, never()).updatePolicy(anyString(), any());
    }
}
