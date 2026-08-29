package io.github.lnyocly.zhiying.domain.studio.adapter.repository;

/** 项目分享 token（P2 收尾）。 */
public interface ProjectShareRepository {

    void updateShare(String projectId, String token, boolean enabled);

    boolean isEnabled(String projectId);

    String tokenOf(String projectId);
}
