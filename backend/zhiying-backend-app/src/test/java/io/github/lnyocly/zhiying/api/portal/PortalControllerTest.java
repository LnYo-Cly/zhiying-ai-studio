package io.github.lnyocly.zhiying.api.portal;

import io.github.lnyocly.zhiying.api.portal.dto.CursorPageResponseDTO;
import io.github.lnyocly.zhiying.api.portal.dto.PortalOverviewResponseDTO;
import io.github.lnyocly.zhiying.cases.portal.IPortalCase;
import io.github.lnyocly.zhiying.trigger.http.portal.PortalController;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup;

class PortalControllerTest {
    @Test
    void exposesStableSummaryEndpoint() throws Exception {
        IPortalCase portal = () -> new PortalOverviewResponseDTO(
                "1",
                new PortalOverviewResponseDTO.AuthResponseDTO(false, true),
                null,
                null,
                List.of(),
                List.of(new PortalOverviewResponseDTO.SkillResponseDTO(
                        "skill_storyboard_planner", "分镜规划", "/brand/skills/storyboard.svg",
                        "把一句灵感拆成可执行的镜头路径", "编排", 0, true
                )),
                List.of(),
                List.of(),
                new CursorPageResponseDTO<>(List.of(), null, false),
                new PortalOverviewResponseDTO.ComposerResponseDTO(false, "输入你的创意", 20_000)
        );
        MockMvc mvc = standaloneSetup(new PortalController(portal)).build();

        mvc.perform(get("/api/v1/portal/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.schemaVersion").value("1"))
                .andExpect(jsonPath("$.auth.authenticated").value(false))
                .andExpect(jsonPath("$.auth.loginRequired").value(true))
                .andExpect(jsonPath("$.banners").isArray())
                .andExpect(jsonPath("$.skills").isArray())
                .andExpect(jsonPath("$.skills[0].id").value("skill_storyboard_planner"))
                .andExpect(jsonPath("$.skills[0].name").value("分镜规划"))
                .andExpect(jsonPath("$.skills[0].runtime_name").doesNotExist())
                .andExpect(jsonPath("$.skills[0].runtimeName").doesNotExist())
                .andExpect(jsonPath("$.skills[0].content").doesNotExist())
                .andExpect(jsonPath("$.categories").isArray())
                .andExpect(jsonPath("$.works.items").isArray())
                .andExpect(jsonPath("$.works.hasMore").value(false));
    }
}
