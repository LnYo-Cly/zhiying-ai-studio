package io.github.lnyocly.zhiying.cases.generation;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.lnyocly.zhiying.api.error.GenerationProblem;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationRequestDTO;
import io.github.lnyocly.zhiying.api.generation.dto.GenerationTaskResponseDTO;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import org.springframework.http.HttpStatus;

import java.util.List;

/**
 * 死信集合查询与管理员显式重放。死信成员只认持久化事实：FAILED 且
 * error.code=generation_retry_exhausted——与当次重试配置无关，配置回滚不改写
 * 集合成员。重放按持久化的原始请求包在同一 project+owner 下走完整 TASK 创建
 * 路径（幂等→复用→计费→落库→入队），原行只读不可变；已终态的外部链路
 * （composerSubmissionId/origin）不随重放复活，重放产物只挂在新任务行上。
 */
final class GenerationDeadLetters {

    static final String EXHAUSTED_CODE = "generation_retry_exhausted";
    private static final int DEFAULT_LIMIT = 50;
    private static final int MAX_LIMIT = 200;

    private final GenerationTaskRepository repository;
    private final ObjectMapper objectMapper;
    private final GenerationTaskCaseImpl taskCase;

    GenerationDeadLetters(GenerationTaskRepository repository, ObjectMapper objectMapper,
                          GenerationTaskCaseImpl taskCase) {
        this.repository = repository;
        this.objectMapper = objectMapper;
        this.taskCase = taskCase;
    }

    List<GenerationTaskResponseDTO> list(int limit) {
        int pageSize = Math.min(Math.max(limit <= 0 ? DEFAULT_LIMIT : limit, 1), MAX_LIMIT);
        return repository.listRetryExhausted(pageSize).stream()
                .map(GenerationTaskViews::toResponse).toList();
    }

    /**
     * 显式重放一条死信：新 taskId、幂等键 {@code replay_<原幂等键>}（同一死信重复
     * 重放幂等；保留原键使 episode 归组仍命中）。真实 miss 正常 gen_freeze；
     * 同 owner 的有效复用命中照常免新费。额度不足等创建失败在入队前抛出，不落任何新行。
     */
    GenerationCreation replay(String taskId) {
        GenerationTask original = repository.findById(taskId).orElseThrow(() ->
                problem(HttpStatus.NOT_FOUND, "generation_task_not_found", "生成任务不存在"));
        if (original.status() != GenerationTaskStatus.FAILED || original.error() == null
                || !EXHAUSTED_CODE.equals(original.error().code())) {
            throw problem(HttpStatus.CONFLICT, "generation_not_dead_lettered",
                    "任务不在重试耗尽死信集合中，不能重放");
        }
        GenerationRequestDTO originalRequest = readRequest(original);
        ObjectNode replayedPackage = originalRequest.referencePackage() instanceof ObjectNode node
                ? node.deepCopy() : objectMapper.createObjectNode();
        // 终态外部链路不随重放复活：composer 提交已收尾、agent 资产归属不回链。
        replayedPackage.remove("composerSubmissionId");
        replayedPackage.remove("origin");
        // 原 payload 已过 loose→strict 归一：loose 条目已消费为 references 条目并持久化。
        // 重放时移除已消费的 loose 输入，防止归一化再次追加造成引用翻倍；canonical
        // references（严格条目 + loose 派生条目）按原顺序原样保留。
        JsonNode loose = replayedPackage.path("looseReferences");
        if (loose.isArray() && !loose.isEmpty()) {
            replayedPackage.remove("looseReferences");
        }
        GenerationRequestDTO replayed = new GenerationRequestDTO(
                originalRequest.schemaVersion(), original.projectId(), "replay_" + original.idempotencyKey(),
                originalRequest.model(), originalRequest.candidateCount(), replayedPackage);
        return taskCase.createWithReuse(replayed, null, original.ownerUserId(), GenerationChargeOwner.TASK);
    }

    private GenerationRequestDTO readRequest(GenerationTask task) {
        try {
            return objectMapper.readValue(task.requestPayloadJson(), GenerationRequestDTO.class);
        } catch (Exception exception) {
            throw problem(HttpStatus.CONFLICT, "generation_payload_unreadable",
                    "任务持久化请求包无法解析，不能重放");
        }
    }

    private GenerationProblem problem(HttpStatus status, String code, String message) {
        return new GenerationProblem(status, code, message, false);
    }
}
