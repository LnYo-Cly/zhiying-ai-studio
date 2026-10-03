package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;

/**
 * W4b 复用感知创建结果。{@code task} 是本次调用解析到的任务(新建即 {@code queued},
 * 命中即既有 {@code succeeded});{@code reusedOutput} 非空表示命中,携带该产物的持久化
 * 文件元数据。命中时没有队列消息、没有 provider 调用、也不会再有 worker 投递——
 * 带逐提交终态契约的调用方(composer 桥、agent 审批交付)必须据此同步收尾。
 */
public record GenerationCreation(GenerationTaskResponseDTO task, StorageService.StoredFile reusedOutput) {

    public boolean reused() {
        return reusedOutput != null;
    }
}
