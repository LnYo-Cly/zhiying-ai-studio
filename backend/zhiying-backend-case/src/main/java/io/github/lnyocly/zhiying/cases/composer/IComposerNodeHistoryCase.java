package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.composer.dto.ComposerNodeHistoryResponseDTO;

public interface IComposerNodeHistoryCase {

    /**
     * 节点级媒体版本历史：项目成员（v_project_access）可读，按创建时间倒序返回该节点历次成功生成。
     */
    ComposerNodeHistoryResponseDTO list(String projectId, String nodeId);
}
