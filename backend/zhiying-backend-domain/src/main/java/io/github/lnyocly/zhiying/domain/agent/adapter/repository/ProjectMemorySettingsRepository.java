package io.github.lnyocly.zhiying.domain.agent.adapter.repository;

import java.time.Instant;

/**
 * 项目级 Agent 记忆开关（Y3-PR3 / G6，裁决 #15）。
 *
 * <p>单独一个接口而不是挂到 {@code ProjectRepository} 上：开关只服务于记忆能力，
 * 让项目仓储的既有实现（含各处测试替身）不必为了一个无关的开关改签名。
 * 落库位置是 {@code studio_project.agent_memory_enabled}（列见 V73）。
 */
public interface ProjectMemorySettingsRepository {

    /** 关闭后不抽取、不检索；项目行缺失按默认开启。 */
    boolean isEnabled(String projectId);

    /** 写开关（owner 专属，权限在 case 层校验）。@return 影响行数 */
    int updateEnabled(String projectId, boolean enabled, Instant updatedAt);
}
