package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.ApprovalDecisionRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ApprovalItemRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.ProjectActionPolicy;
import io.github.lnyocly.zhiying.domain.agent.model.entity.AgentSessionEntity;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * C3：Agent 审批入口的策略判定——approve 受开关约束、reject 恒放行（会话属主必须能
 * 清理自己挂起的等待），request_generation 含 video 项时再叠加视频开关。
 */
class StudioAgentApprovalActionPolicyTest {

    private static final String PROJECT = "prj_1";
    private static final String EDITOR = "usr_editor";

    private ProjectActionPolicy policy = ProjectActionPolicy.ALLOW_ALL;
    private String role = ProjectRepository.ROLE_EDITOR;

    private final ProjectAccessGuard guard = new ProjectAccessGuard(new FakeProjects(), () -> EDITOR);
    private final StudioAgentActionPolicy actionPolicy = new StudioAgentActionPolicy(guard);

    private static final Map<String, Object> OPS_ARGUMENTS =
            Map.of("summary", "两刀", "ops", List.of(Map.of("kind", "timeline.split", "nodeId", "n1", "at", 2)));
    private static final Map<String, Object> SINGLE_VIDEO_ARGUMENTS =
            Map.of("modality", "video", "modelId", "video-model", "prompt", "转身镜头");

    @Test
    void restrictedEditorCannotApproveCanvasOps() {
        policy = new ProjectActionPolicy(false, true);

        ApiProblem denied = assertThrows(ApiProblem.class, () -> actionPolicy.requireApprovalAllowed(
                session(PROJECT, EDITOR), "workspace_propose_ops", OPS_ARGUMENTS, approve()));

        assertEquals("project_action_restricted", denied.code());
        assertEquals(403, denied.status().value());
    }

    @Test
    void restrictedEditorCanStillRejectItsOwnPendingApproval() {
        policy = new ProjectActionPolicy(false, false);

        assertDoesNotThrow(() -> actionPolicy.requireApprovalAllowed(
                session(PROJECT, EDITOR), "request_generation", SINGLE_VIDEO_ARGUMENTS, reject()));
    }

    @Test
    void ownerIsNeverBlockedByTheEditorPolicy() {
        role = ProjectRepository.ROLE_OWNER;
        policy = new ProjectActionPolicy(false, false);

        assertDoesNotThrow(() -> actionPolicy.requireApprovalAllowed(
                session(PROJECT, EDITOR), "request_generation", SINGLE_VIDEO_ARGUMENTS, approve()));
    }

    @Test
    void videoGenerationNeedsItsOwnSwitchEvenWhenApprovalIsAllowed() {
        policy = new ProjectActionPolicy(true, false);
        ApiProblem denied = assertThrows(ApiProblem.class, () -> actionPolicy.requireApprovalAllowed(
                session(PROJECT, EDITOR), "request_generation", SINGLE_VIDEO_ARGUMENTS, approve()));
        assertEquals("project_action_restricted", denied.code());
        assertTrue(denied.getMessage().contains("视频生成"), denied.getMessage());

        policy = new ProjectActionPolicy(true, true);
        assertDoesNotThrow(() -> actionPolicy.requireApprovalAllowed(
                session(PROJECT, EDITOR), "request_generation", SINGLE_VIDEO_ARGUMENTS, approve()));
    }

    @Test
    void imageOnlyBatchDoesNotNeedTheVideoSwitch() {
        policy = new ProjectActionPolicy(true, false);
        Map<String, Object> arguments = Map.of("items", List.of(
                Map.of("index", 1, "modality", "image", "modelId", "image-model", "selected", true)));

        assertDoesNotThrow(() -> actionPolicy.requireApprovalAllowed(
                session(PROJECT, EDITOR), "request_generation", arguments, approve()));
    }

    @Test
    void batchCountsOnlyTheVideoItemsThatStaySelected() {
        policy = new ProjectActionPolicy(true, false);
        Map<String, Object> arguments = Map.of("items", List.of(
                Map.of("index", 1, "modality", "video", "modelId", "video-model", "selected", true),
                Map.of("index", 2, "modality", "image", "modelId", "image-model", "selected", true)));

        ApiProblem denied = assertThrows(ApiProblem.class, () -> actionPolicy.requireApprovalAllowed(
                session(PROJECT, EDITOR), "request_generation", arguments, approve()));
        assertEquals("project_action_restricted", denied.code());

        ApprovalDecisionRequestDTO videoUnchecked = new ApprovalDecisionRequestDTO(
                "approve", null, null, null, null, null, null,
                List.of(new ApprovalItemRequestDTO(1, false, null, null)));
        assertDoesNotThrow(() -> actionPolicy.requireApprovalAllowed(
                session(PROJECT, EDITOR), "request_generation", arguments, videoUnchecked),
                "用户取消勾选唯一 video 项后不进视频管线");
    }

    @Test
    void sessionWithoutProjectSkipsPolicyLikeLegacySessions() {
        policy = new ProjectActionPolicy(false, false);

        assertDoesNotThrow(() -> actionPolicy.requireApprovalAllowed(
                session(null, EDITOR), "workspace_propose_ops", OPS_ARGUMENTS, approve()));
    }

    @Test
    void missingGuardWiringDoesNotBlock() {
        StudioAgentActionPolicy unwired = new StudioAgentActionPolicy(null);

        assertDoesNotThrow(() -> unwired.requireApprovalAllowed(
                session(PROJECT, EDITOR), "workspace_propose_ops", OPS_ARGUMENTS, approve()));
    }

    private static ApprovalDecisionRequestDTO approve() {
        return new ApprovalDecisionRequestDTO("approve", null, null, null, null, null);
    }

    private static ApprovalDecisionRequestDTO reject() {
        return new ApprovalDecisionRequestDTO("reject", null, null, null, null, null);
    }

    private static AgentSessionEntity session(String projectId, String userId) {
        AgentSessionEntity session = new AgentSessionEntity();
        session.setId("ses_1");
        session.setUserId(userId);
        session.setProjectId(projectId);
        return session;
    }

    private final class FakeProjects implements ProjectRepository {
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(); }

        public ProjectEntity findOwned(String id, String ownerUserId) { return null; }

        public int insert(ProjectEntity project) { return 1; }

        public int updateOwned(ProjectEntity project) { return 1; }

        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }

        public String findRole(String projectId, String userId) {
            return PROJECT.equals(projectId) && EDITOR.equals(userId) ? role : null;
        }

        public ProjectActionPolicy findActionPolicy(String projectId) {
            return PROJECT.equals(projectId) ? policy : ProjectActionPolicy.ALLOW_ALL;
        }
    }
}
