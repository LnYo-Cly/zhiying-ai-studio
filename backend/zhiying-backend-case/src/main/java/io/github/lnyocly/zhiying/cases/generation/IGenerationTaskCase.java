package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskAdminPageResponseDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;

public interface IGenerationTaskCase {
    GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey);

    /**
     * Owner-explicit variant for off-request callers (composer worker, bridges) where no
     * login context exists; the HTTP path resolves the owner from the session instead.
     */
    GenerationTaskResponseDTO create(GenerationRequestDTO request, String headerKey, String ownerUserId);

    /**
     * 复用感知变体：命中既有产物时同时返回其持久化文件，供 composer 桥等带逐提交终态契约的
     * 调用方在无队列、无 provider 的前提下同步收尾。默认实现不复用（测试替身与无缓存实现）。
     */
    default GenerationCreation createWithReuse(GenerationRequestDTO request, String headerKey, String ownerUserId) {
        return new GenerationCreation(create(request, headerKey, ownerUserId), null);
    }

    /**
     * 同上，但显式声明计费归属：{@link GenerationChargeOwner#TASK} 在真实 miss 入队前
     * 冻结任务自身的 {@code gen_freeze}；{@link GenerationChargeOwner#COMPOSER} 不产生
     * gen_* 资金行（预留已由 composer_freeze 持有）。
     */
    default GenerationCreation createWithReuse(GenerationRequestDTO request, String headerKey,
                                               String ownerUserId, GenerationChargeOwner chargeOwner) {
        return createWithReuse(request, headerKey, ownerUserId);
    }

    GenerationTaskResponseDTO createFromAgentIntent(String projectId, String modelId, String prompt,
                                                    String aspectRatio, String intentKey);

    GenerationTaskResponseDTO get(String taskId);

    /**
     * Admin 列表：projectId/status/origin 可选筛选 + offset 分页。status=active
     * 表示进行中组；origin 取 agent|replay|api。
     */
    GenerationTaskAdminPageResponseDTO listAdmin(String projectId, String status, String origin,
                                                 int limit, int offset);

    /**
     * Episode 归组：同一 project 下幂等键包含 needle 的行（创建时间升序）。
     * needle 取 {@code agent_ep{N}:}（SerialTaskPolicy#episodeIntentNeedle）。
     */
    java.util.List<GenerationTaskResponseDTO> listByIntentNeedle(String projectId, String needle, int limit);

    /**
     * Episode 进度源（P2）：每 project 下每个逻辑生成意图（重放归一到原始意图）
     * 只取最新一行，替代「最近 N 行」窗口。
     */
    java.util.List<GenerationTaskResponseDTO> listEpisodeShots(String projectId, int limit);

    /** 属主取消：他人任务一律 404（HTTP /cancel 与 agent 路径共用）。 */
    void cancel(String taskId);

    /** 管理员取消：无属主限制（/admin/** 路由级鉴权已在更上层完成）。 */
    void cancelAsAdmin(String taskId);

    /**
     * 死信集合：FAILED 且持久化 error.code=generation_retry_exhausted 的任务视图
     * （attempts/category/reason 随 generation-task.v1 快照下发）。
     */
    java.util.List<GenerationTaskResponseDTO> listDeadLetters(int limit);

    /**
     * 管理员显式重放死信：原行只读不可变，按原 owner/project 建一条新任务
     * （幂等键 replay_<原幂等键>——同一死信重复重放幂等，且保留 episode 归组）；
     * TASK 计费规则，有效复用命中仍免新费。
     */
    GenerationCreation replayAsAdmin(String taskId);

    /**
     * SSE 事件流：快照先行（终态即关流语义由调用方完成），listener 收
     * generation-task.v1 JSON 字符串。归属校验与 get() 相同。
     */
    GenerationEventStream streamEvents(String taskId, java.util.function.Consumer<String> listener);
}
