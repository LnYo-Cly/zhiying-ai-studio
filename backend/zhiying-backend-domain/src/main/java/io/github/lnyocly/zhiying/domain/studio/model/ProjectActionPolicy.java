package io.github.lnyocly.zhiying.domain.studio.model;

import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;

/**
 * 项目级高成本动作策略（C3）：只约束 editor 的两类动作，owner 恒放行、viewer 仍走只读拦截。
 * 落在 studio_project 两个布尔列上；缺行/缺值按 {@link #ALLOW_ALL} 处理，保持升级前行为。
 */
public record ProjectActionPolicy(boolean editorCanApproveAgent, boolean editorCanGenerateVideo) {

    public static final ProjectActionPolicy ALLOW_ALL = new ProjectActionPolicy(true, true);

    /** editor 被策略禁止批准 Agent 操作。 */
    public boolean deniesAgentApproval(String role) {
        return ProjectRepository.ROLE_EDITOR.equals(role) && !editorCanApproveAgent;
    }

    /** editor 被策略禁止触发视频生成。 */
    public boolean deniesVideoGeneration(String role) {
        return ProjectRepository.ROLE_EDITOR.equals(role) && !editorCanGenerateVideo;
    }
}
