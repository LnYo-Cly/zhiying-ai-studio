package io.github.lnyocly.zhiying.cases.agent;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.agent.dto.OpenSessionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** StudioAgentCaseImpl 入口边界：会话跨项目越权阻断与空入参 400 校验。 */
class StudioAgentSessionGuardTest {

    private final StudioAgentCaseImpl service = new StudioAgentCaseImpl(
            () -> "usr_attacker",
            null, null, null, null, null, null, null, null, null, null, null, null, null, null,
            new ObjectMapper(), null, null, null, null, null,
            new ProjectAccessGuard(new ProjectRepository() {
                @Override
                public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }

                @Override
                public ProjectEntity findOwned(String id, String ownerUserId) { return null; }

                @Override
                public String findRole(String projectId, String userId) {
                    return "prj_mine".equals(projectId) && "usr_attacker".equals(userId) ? ROLE_OWNER : null;
                }

                @Override
                public int insert(ProjectEntity project) { return 0; }

                @Override
                public int updateOwned(ProjectEntity project) { return 0; }

                @Override
                public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 0; }
            }, () -> "usr_attacker"));

    @Test
    void openSessionRejectsForeignProjectIdAndBlankWorkspace() {
        ApiProblem foreign = assertThrows(ApiProblem.class, () -> service.openSession(
                new OpenSessionRequestDTO("ws_1", "prj_victim", null, null, null, null)));
        assertEquals(HttpStatus.NOT_FOUND, foreign.status());
        assertEquals("project_not_found", foreign.code());

        ApiProblem blankWs = assertThrows(ApiProblem.class, () -> service.openSession(
                new OpenSessionRequestDTO("   ", null, null, null, null, null)));
        assertEquals(HttpStatus.BAD_REQUEST, blankWs.status());
        assertEquals("INVALID_REQUEST", blankWs.code());

        ApiProblem nullReq = assertThrows(ApiProblem.class, () -> service.openSession(null));
        assertEquals(HttpStatus.BAD_REQUEST, nullReq.status());
    }

    @Test
    void sendMessageAndAnswerAskUserRejectNullOrEmptyRequestsWith400() {
        ApiProblem nullMsg = assertThrows(ApiProblem.class, () -> service.sendMessage("ses_1", null));
        assertEquals(HttpStatus.BAD_REQUEST, nullMsg.status());

        ApiProblem emptyMsg = assertThrows(ApiProblem.class, () -> service.sendMessage(
                "ses_1", new SendMessageRequestDTO(null, null, null)));
        assertEquals(HttpStatus.BAD_REQUEST, emptyMsg.status());
        assertEquals("INVALID_MESSAGE", emptyMsg.code());

        ApiProblem nullAsk = assertThrows(ApiProblem.class, () -> service.answerAskUser("ask_1", null));
        assertEquals(HttpStatus.BAD_REQUEST, nullAsk.status());
    }
}
